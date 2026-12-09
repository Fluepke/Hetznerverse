// @ts-check

import { getLocale } from '../locales';
import { connectStream } from '../stream';
import { trackHomeScrollbarDrag } from '../utils/scrollbar_drag';

import {
  fetchAnnouncements,
  updateAnnouncements,
  updateReaction as updateAnnouncementsReaction,
  deleteAnnouncement,
} from './announcements';
import { updateConversations } from './conversations';
import { processNewNotificationForGroups, refreshStaleNotificationGroups, pollRecentNotifications as pollRecentGroupNotifications } from './notification_groups';
import { updateNotifications } from './notifications';
import { updateHeldStatuses, updateStatus } from './statuses';
import {
  updateTimeline,
  updateHeldHomeTimeline,
  deleteFromTimelines,
  deleteHeldTimelineStatuses,
  expandHomeTimeline,
  connectTimeline,
  disconnectTimeline,
  fillHomeTimelineGaps,
  fillPublicTimelineGaps,
  fillCommunityTimelineGaps,
  fillListTimelineGaps,
} from './timelines';

/**
 * @param {number} max
 * @returns {number}
 */
const randomUpTo = max =>
  Math.floor(Math.random() * Math.floor(max));

/**
 * @typedef {import('mastodon/store').AppDispatch} Dispatch
 * @typedef {import('mastodon/store').GetState} GetState
 * @typedef {import('redux').UnknownAction} UnknownAction
 * @typedef {(dispatch: Dispatch, getState: GetState) => Promise<void>} FallbackFunction
 */

/**
 * @typedef {(dispatch: Dispatch, getState: GetState) => () => void} StreamThunk
 */

/**
 * @param {string} timelineId
 * @param {string} channelName
 * @param {Object.<string, string>} params
 * @param {Object} options
 * @param {FallbackFunction} [options.fallback]
 * @param {() => UnknownAction} [options.fillGaps]
 * @param {(status: object) => boolean} [options.accept]
 * @returns {StreamThunk}
 */
export const connectTimelineStream = (timelineId, channelName, params = {}, options = {}) => {
  const { messages } = getLocale();

  // Public streams are currently not returning personalized quote policies
  const bogusQuotePolicy = channelName.startsWith('public') || channelName.startsWith('hashtag');
  const batch = timelineId === 'home';

  /** @param {ReturnType<typeof trackHomeScrollbarDrag>} [scrollbar] */
  const connect = (scrollbar) => connectStream(channelName, params, (dispatch, getState) => {
    // @ts-ignore
    const locale = getState().getIn(['meta', 'locale']);

    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let pollingId;

    /**
     * @param {() => void} update
     * @param {() => void} [onRelease]
     */
    const applyWhenScrollbarIdle = (update, onRelease) => {
      if (scrollbar) scrollbar.run(update, onRelease);
      else update();
    };
    const publishReleasedNotifications = () => {
      dispatch({ type: 'notificationGroups/publishReleased' });
    };
    /** @param {import('../api_types/statuses').ApiStatusJSON[]} statuses */
    const publishHeldPosts = (statuses) => dispatch(updateHeldHomeTimeline(statuses));
    /** @param {import('../api_types/statuses').ApiStatusJSON[]} statuses */
    const publishHeldEdits = (statuses) => dispatch(updateHeldStatuses(statuses));
    /** @param {string[]} ids */
    const publishHeldDeletions = (ids) => dispatch(deleteHeldTimelineStatuses(ids));

    /**
     * @param {FallbackFunction} fallback
     * @param {number} delay
     */
    const scheduleFallback = (fallback, delay) => {
      const timer = setTimeout(() => {
        applyWhenScrollbarIdle(() => {
          if (pollingId !== timer) return;

          void fallback(dispatch, getState).then(() => {
            if (pollingId === timer) scheduleFallback(fallback, 20000 + randomUpTo(20000));
          });
        });
      }, delay);
      pollingId = timer;
    };

    return {
      onConnect() {
        clearTimeout(pollingId);
        pollingId = undefined;

        applyWhenScrollbarIdle(() => {
          dispatch(connectTimeline(timelineId));
          if (options.fillGaps) dispatch(options.fillGaps());
        });
      },

      onDisconnect() {
        applyWhenScrollbarIdle(() => dispatch(disconnectTimeline({ timeline: timelineId })));

        if (options.fallback) {
          clearTimeout(pollingId);
          scheduleFallback(options.fallback, randomUpTo(40000));
        }
      },

      onReceive(data) {
        switch (data.event) {
        case 'update': {
          // @ts-expect-error
          const status = JSON.parse(data.payload);
          if (scrollbar?.held && !options.accept && !bogusQuotePolicy) {
            scrollbar.runPosts(status, publishHeldPosts);
            break;
          }
          applyWhenScrollbarIdle(() => dispatch(updateTimeline(timelineId, status, {
            accept: options.accept,
            bogusQuotePolicy,
            batch,
          })));
          break;
        }
        case 'status.update': {
          // @ts-expect-error
          const status = JSON.parse(data.payload);
          if (scrollbar?.held) {
            scrollbar.runPosts(status, publishHeldEdits);
            break;
          }
          applyWhenScrollbarIdle(() => dispatch(updateStatus(status, { bogusQuotePolicy, batch })));
          break;
        }
        case 'delete':
          if (typeof data.payload !== 'string') break;
          if (scrollbar?.held) {
            scrollbar.runDeletion(data.payload, publishHeldDeletions);
          } else {
            dispatch(deleteFromTimelines(data.payload, { batch }));
          }
          break;
        case 'notification': {
          // @ts-expect-error
          const notificationJSON = JSON.parse(data.payload);
          const batchAfterDrag = scrollbar?.held ?? false;
          applyWhenScrollbarIdle(() => {
            dispatch(updateNotifications(notificationJSON, messages, locale));
            // TODO: remove this once the groups feature replaces the previous one
            dispatch(processNewNotificationForGroups({ notification: notificationJSON, batch: batchAfterDrag }));
          }, batchAfterDrag ? publishReleasedNotifications : undefined);
          break;
        }
        case 'notifications_merged': {
          applyWhenScrollbarIdle(() => dispatch(refreshStaleNotificationGroups()));
          break;
        }
        case 'conversation': {
          // @ts-expect-error
          const conversation = JSON.parse(data.payload);
          applyWhenScrollbarIdle(() => dispatch(updateConversations(conversation)));
          break;
        }
        case 'announcement': {
          // @ts-expect-error
          const announcement = JSON.parse(data.payload);
          applyWhenScrollbarIdle(() => dispatch(updateAnnouncements(announcement)));
          break;
        }
        case 'announcement.reaction': {
          // @ts-expect-error
          const reaction = JSON.parse(data.payload);
          applyWhenScrollbarIdle(() => dispatch(updateAnnouncementsReaction(reaction)));
          break;
        }
        case 'announcement.delete':
          applyWhenScrollbarIdle(() => dispatch(deleteAnnouncement(data.payload)));
          break;
        }
      },
    };
  });

  return (dispatch, getState) => {
    const scrollbar = timelineId === 'home' ? trackHomeScrollbarDrag(getState) : undefined;
    try {
      const disconnect = connect(scrollbar)(dispatch, getState);
      return () => {
        scrollbar?.dispose();
        disconnect();
      };
    } catch (error) {
      scrollbar?.dispose();
      throw error;
    }
  };
};

/**
 * @param {Dispatch} dispatch
 */
async function refreshHomeTimelineAndNotification(dispatch) {
  await dispatch(expandHomeTimeline());

  // TODO: polling for merged notifications
  try {
    await dispatch(pollRecentGroupNotifications());
  } catch {
    // TODO
  }

  await dispatch(fetchAnnouncements());
}

/**
 * @returns {StreamThunk}
 */
export const connectUserStream = () =>
  connectTimelineStream('home', 'user', {}, {
    fallback: refreshHomeTimelineAndNotification,
    // @ts-expect-error
    fillGaps: fillHomeTimelineGaps
  });

/**
 * @param {Object} options
 * @param {boolean} [options.onlyMedia]
 * @returns {StreamThunk}
 */
export const connectCommunityStream = ({ onlyMedia } = {}) =>
  connectTimelineStream(`community${onlyMedia ? ':media' : ''}`, `public:local${onlyMedia ? ':media' : ''}`, {}, {
    // @ts-expect-error
    fillGaps: () => (fillCommunityTimelineGaps({ onlyMedia }))
  });

/**
 * @param {Object} options
 * @param {boolean} [options.onlyMedia]
 * @param {boolean} [options.onlyRemote]
 * @returns {StreamThunk}
 */
export const connectPublicStream = ({ onlyMedia, onlyRemote } = {}) =>
  connectTimelineStream(`public${onlyRemote ? ':remote' : ''}${onlyMedia ? ':media' : ''}`, `public${onlyRemote ? ':remote' : ''}${onlyMedia ? ':media' : ''}`, {}, {
    // @ts-expect-error
    fillGaps: () => fillPublicTimelineGaps({ onlyMedia, onlyRemote })
  });

/**
 * @param {string} columnId
 * @param {string} tagName
 * @param {boolean} onlyLocal
 * @param {(status: object) => boolean} accept
 * @returns {StreamThunk}
 */
export const connectHashtagStream = (columnId, tagName, onlyLocal, accept) =>
  connectTimelineStream(`hashtag:${columnId}${onlyLocal ? ':local' : ''}`, `hashtag${onlyLocal ? ':local' : ''}`, { tag: tagName }, { accept });

/**
 * @returns {StreamThunk}
 */
export const connectDirectStream = () =>
  connectTimelineStream('direct', 'direct');

/**
 * @param {string} listId
 * @returns {StreamThunk}
 */
export const connectListStream = listId =>
  connectTimelineStream(`list:${listId}`, 'list', { list: listId }, {
    // @ts-expect-error
    fillGaps: () => fillListTimelineGaps(listId)
  });
