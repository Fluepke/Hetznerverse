import PropTypes from 'prop-types';

import { lruMemoize } from '@reduxjs/toolkit';
import ImmutablePropTypes from 'react-immutable-proptypes';
import { ImmutablePureComponent } from 'react-immutable-pure-component';

import { debounce } from 'lodash';

import { TIMELINE_GAP, TIMELINE_PINNED_VIEW_ALL, TIMELINE_SUGGESTIONS } from 'mastodon/actions/timelines';
import { isNonStatusId } from 'mastodon/actions/timelines_typed';
import { RegenerationIndicator } from 'mastodon/components/regeneration_indicator';
import { InlineFollowSuggestions } from 'mastodon/features/home_timeline/components/inline_follow_suggestions';
import { PinnedShowAllButton } from '@/mastodon/features/account_timeline/components/pinned_statuses';

import { Status } from './status';

import { LoadGap } from './load_gap';
import ScrollableList from './scrollable_list';


export default class StatusList extends ImmutablePureComponent {

  static propTypes = {
    scrollKey: PropTypes.string.isRequired,
    statusIds: ImmutablePropTypes.list.isRequired,
    featuredStatusIds: ImmutablePropTypes.list,
    onLoadMore: PropTypes.func,
    onScrollToTop: PropTypes.func,
    onScroll: PropTypes.func,
    trackScroll: PropTypes.bool,
    isLoading: PropTypes.bool,
    isPartial: PropTypes.bool,
    hasMore: PropTypes.bool,
    prepend: PropTypes.node,
    emptyMessage: PropTypes.node,
    alwaysPrepend: PropTypes.bool,
    withCounters: PropTypes.bool,
    timelineId: PropTypes.string,
    lastId: PropTypes.string,
    bindToDocument: PropTypes.bool,
    statusProps: PropTypes.object,
  };

  static defaultProps = {
    trackScroll: true,
  };

  handleLoadOlder = debounce(() => {
    const { statusIds, lastId, onLoadMore } = this.props;
    onLoadMore(lastId || statusIds.findLast(id => !isNonStatusId(id)));
  }, 300, { leading: true });

  setRef = c => {
    this.node = c;
  };

  // A change to the shared post props starts with a fresh element cache.
  getStatusElementCache = lruMemoize(() => ({ elements: new Map() }));

  getStatuses = lruMemoize((statusIds, featuredStatusIds, timelineId, scrollKey, withCounters, statusProps, onLoadMore, gapLoading) => {
    const cache = this.getStatusElementCache(timelineId, scrollKey, withCounters, statusProps);
    const elements = new Map();
    const getStatusElement = (id, featured = false) => {
      const key = featured ? `f-${id}` : id;
      const element = cache.elements.get(key) ?? (
        <Status
          key={key}
          id={id}
          featured={featured || undefined}
          contextType={timelineId}
          scrollKey={featured ? undefined : scrollKey}
          showThread
          withCounters={withCounters}
          {...statusProps}
        />
      );
      elements.set(key, element);
      return element;
    };

    let scrollableContent = Array.from(statusIds, (statusId, index) => {
      switch(statusId) {
      case TIMELINE_SUGGESTIONS:
        return (
          <InlineFollowSuggestions key={TIMELINE_SUGGESTIONS} />
        );
      case TIMELINE_GAP:
        return (
          <LoadGap
            key={'gap:' + statusIds.get(index + 1)}
            disabled={gapLoading}
            param={index > 0 ? statusIds.get(index - 1) : null}
            onClick={onLoadMore}
          />
        );
      default:
        return getStatusElement(statusId);
      }
    });

    if (featuredStatusIds) {
      scrollableContent = Array.from(featuredStatusIds, statusId => {
        if (statusId === TIMELINE_PINNED_VIEW_ALL) {
          return <PinnedShowAllButton key={TIMELINE_PINNED_VIEW_ALL} />
        }
        return getStatusElement(statusId, true);
      }).concat(scrollableContent);
    }

    cache.elements = elements;
    return scrollableContent;
  });

  render () {
    const { statusIds, featuredStatusIds, onLoadMore, timelineId, statusProps, ...other } = this.props;
    const { isLoading, isPartial, scrollKey, withCounters } = other;

    if (isPartial) {
      return <RegenerationIndicator />;
    }

    const showLoading = isLoading && statusIds.size === 0;
    const scrollableContent = statusIds.size > 0 ? this.getStatuses(
      statusIds,
      featuredStatusIds,
      timelineId,
      scrollKey,
      withCounters,
      statusProps,
      onLoadMore,
      Boolean(isLoading && statusIds.includes(TIMELINE_GAP)),
    ) : null;

    return (
      <ScrollableList {...other} timelineId={timelineId} keyedChildren showLoading={showLoading} onLoadMore={onLoadMore && this.handleLoadOlder} ref={this.setRef}>
        {scrollableContent}
      </ScrollableList>
    );
  }
}
