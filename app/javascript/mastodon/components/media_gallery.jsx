import PropTypes from 'prop-types';
import { PureComponent } from 'react';

import { FormattedMessage } from 'react-intl';

import classNames from 'classnames';

import { is } from 'immutable';
import ImmutablePropTypes from 'react-immutable-proptypes';

import { debounce } from 'lodash';

import { AltTextBadge } from 'mastodon/components/alt_text_badge';
import { Blurhash } from 'mastodon/components/blurhash';
import { SpoilerButton } from 'mastodon/components/spoiler_button';
import { formatTime } from 'mastodon/utils/media_playback';
import { supportsAutoSizes } from 'mastodon/utils/auto_image_sizes';
import { whenMediaNearViewport } from 'mastodon/utils/media_viewport';

import { autoPlayGif, displayMedia, useBlurhash } from '../initial_state';
import { IconButton } from './button';
import { getMediaGalleryClass, getGalleryAspect } from './media_gallery_layout';
import { EyeSlashIcon } from '@phosphor-icons/react';

const hasResponsiveWidths = (previewWidth, originalWidth) =>
  typeof originalWidth === 'number' && typeof previewWidth === 'number';

const hasResponsiveImage = (attachment) =>
  attachment.get('type') === 'image' && hasResponsiveWidths(
    attachment.getIn(['meta', 'small', 'width']),
    attachment.getIn(['meta', 'original', 'width']),
  );

class Item extends PureComponent {

  static propTypes = {
    attachment: ImmutablePropTypes.map.isRequired,
    lang: PropTypes.string,
    standalone: PropTypes.bool,
    index: PropTypes.number.isRequired,
    size: PropTypes.number.isRequired,
    onClick: PropTypes.func.isRequired,
    displayWidth: PropTypes.number,
    lazyLoad: PropTypes.bool,
    autoSizes: PropTypes.bool,
    visible: PropTypes.bool.isRequired,
    autoplay: PropTypes.bool,
  };

  static defaultProps = {
    standalone: false,
    index: 0,
    size: 1,
  };

  state = {
    loaded: false,
    error: false,
    videoRequested: false,
  };

  handleVideoRef = (node) => {
    this.cancelVideoObservation?.();
    this.cancelVideoObservation = undefined;

    if (node && this.props.lazyLoad && !this.state.videoRequested) {
      this.cancelVideoObservation = whenMediaNearViewport(node, () => {
        this.setState({ videoRequested: true });
      });
    }
  };

  handleMouseEnter = ({ currentTarget }) => {
    if (this.hoverToPlay()) {
      if (this.props.lazyLoad && !this.state.videoRequested) {
        this.cancelVideoObservation?.();
        this.setState({ videoRequested: true }, () => {
          if (currentTarget.matches(':hover')) currentTarget.play();
        });
      } else {
        currentTarget.play();
      }
    }
  };

  handleMouseLeave = (e) => {
    if (this.hoverToPlay()) {
      e.target.pause();
      e.target.currentTime = 0;
    }
  };

  getAutoPlay() {
    return this.props.autoplay || autoPlayGif;
  }

  hoverToPlay () {
    const { attachment } = this.props;
    return !this.getAutoPlay() && ['gifv', 'video'].includes(attachment.get('type'));
  }

  handleClick = (e) => {
    const { index, onClick } = this.props;

    if (e.button === 0 && !(e.ctrlKey || e.metaKey)) {
      if (this.hoverToPlay()) {
        e.target.pause();
        e.target.currentTime = 0;
      }
      e.preventDefault();
      onClick(index);
    }

    e.stopPropagation();
  };

  handleImageLoad = ({ currentTarget }) => {
    if (useBlurhash && this.props.attachment.get('blurhash')) {
      if (!this.state.loaded) this.setState({ loaded: true });
    } else if (currentTarget.dataset.loaded !== 'true') {
      // The solid background follows the media element without another render.
      this.loadedPlainPreview = true;
      currentTarget.dataset.loaded = 'true';
    }
  };

  handleImageError = () => {
    this.setState({ error: true });
  };

  render () {
    const { attachment, lang, index, size, standalone, displayWidth, visible, lazyLoad, autoSizes } = this.props;

    let badge, thumbnail;

    let width  = 50;
    let height = 100;

    if (size === 1) {
      width = 100;
    }

    if (size === 4 || (size === 3 && index > 0)) {
      height = 50;
    }

    const description = attachment.getIn(['translation', 'description']) || attachment.get('description');
    const type = attachment.get('type');
    const hash = useBlurhash && attachment.get('blurhash');
    const loaded = this.state.loaded || this.loadedPlainPreview;
    let preview;
    if (hash && (type === 'unknown' || !visible || !loaded)) {
      preview = <Blurhash hash={hash} className='media-gallery__preview' lazyLoad={lazyLoad} />;
    }

    if (type === 'unknown') {
      return (
        <div className={classNames('media-gallery__item', { standalone, 'media-gallery__item--tall': height === 100, 'media-gallery__item--wide': width === 100 })} key={attachment.get('id')}>
          <a className='media-gallery__item-thumbnail' href={attachment.get('remote_url') || attachment.get('url')} style={{ cursor: 'pointer' }} title={description} lang={lang} target='_blank' rel='noopener'>
            {preview ?? <div className='media-gallery__preview' />}
          </a>
        </div>
      );
    } else if (type === 'image') {
      const previewUrl   = attachment.get('preview_url');
      const previewWidth = attachment.getIn(['meta', 'small', 'width']);

      const originalUrl   = attachment.get('url');
      const originalWidth = attachment.getIn(['meta', 'original', 'width']);

      const hasSize = hasResponsiveWidths(previewWidth, originalWidth);

      const srcSet = hasSize ? `${originalUrl} ${originalWidth}w, ${previewUrl} ${previewWidth}w` : null;
      let sizes;
      if (hasSize) {
        if (autoSizes) sizes = 'auto';
        else if (displayWidth > 0) sizes = `${displayWidth * (width / 100)}px`;
      }

      const focusX = attachment.getIn(['meta', 'focus', 'x']) || 0;
      const focusY = attachment.getIn(['meta', 'focus', 'y']) || 0;
      const x      = ((focusX /  2) + .5) * 100;
      const y      = ((focusY / -2) + .5) * 100;

      thumbnail = (
        <a
          className='media-gallery__item-thumbnail'
          href={attachment.get('remote_url') || originalUrl}
          onClick={this.handleClick}
          target='_blank'
          rel='noopener'
        >
          <img
            src={previewUrl}
            srcSet={srcSet}
            sizes={sizes}
            loading={lazyLoad ? 'lazy' : undefined}
            alt={description}
            lang={lang}
            style={{ objectPosition: `${x}% ${y}%` }}
            onLoad={this.handleImageLoad}
            onError={this.handleImageError}
          />
        </a>
      );
    } else if (type === 'gifv' || type === 'video') {
      const autoPlay = this.getAutoPlay();
      const duration = attachment.getIn(['meta', 'original', 'duration']);

      if (type === 'gifv') {
        badge = <span className='media-gallery__label'>GIF</span>;
      } else {
        badge = <span className='media-gallery__label'>{formatTime(Math.floor(duration))}</span>;
      }

      thumbnail = (
        <div className={classNames('media-gallery__gifv', { autoplay: autoPlay })}>
          <video
            className='media-gallery__item-gifv-thumbnail'
            aria-label={description}
            lang={lang}
            role='application'
            ref={this.handleVideoRef}
            src={!lazyLoad || this.state.videoRequested ? attachment.get('url') : undefined}
            onClick={this.handleClick}
            onMouseEnter={this.handleMouseEnter}
            onMouseLeave={this.handleMouseLeave}
            onLoadedData={this.handleImageLoad}
            autoPlay={autoPlay}
            playsInline
            loop
            muted
          />
        </div>
      );
    }

    return (
      <div
        className={classNames('media-gallery__item', {
          standalone,
          'media-gallery__item--plain-preview': !hash && (!visible || !this.state.loaded),
          'media-gallery__item--error': this.state.error,
          'media-gallery__item--tall': height === 100,
          'media-gallery__item--wide': width === 100,
        })}
        key={attachment.get('id')}
      >
        {preview}

        {visible && thumbnail}

        {visible && description && <AltTextBadge description={description} />}

        {visible && badge && (
          <div className='media-gallery__item__badges'>
            {badge}
          </div>
        )}
      </div>
    );
  }

}

class MediaGallery extends PureComponent {

  static propTypes = {
    sensitive: PropTypes.bool,
    media: ImmutablePropTypes.list.isRequired,
    lang: PropTypes.string,
    size: PropTypes.object,
    height: PropTypes.number.isRequired,
    onOpenMedia: PropTypes.func.isRequired,
    defaultWidth: PropTypes.number,
    lazyLoad: PropTypes.bool,
    cacheWidth: PropTypes.func,
    visible: PropTypes.bool,
    autoplay: PropTypes.bool,
    onToggleVisibility: PropTypes.func,
    matchedFilters: PropTypes.arrayOf(PropTypes.string),
  };

  state = {
    visible: this.props.visible !== undefined ? this.props.visible : (displayMedia !== 'hide_all' && !this.props.sensitive || displayMedia === 'show_all'),
    width: this.props.defaultWidth,
  };

  componentDidMount () {
    this.updateWidthTracking();
  }

  componentWillUnmount () {
    window.removeEventListener('resize', this.handleResize);
    this.handleResize.cancel();
  }

  componentDidUpdate (prevProps) {
    this.updateWidthTracking();
    if (!is(prevProps.media, this.props.media) && this.props.visible === undefined) {
      this.setState({ visible: displayMedia !== 'hide_all' && !this.props.sensitive || displayMedia === 'show_all' });
    } else if (!is(prevProps.visible, this.props.visible) && this.props.visible !== undefined) {
      this.setState({ visible: this.props.visible });
    }
  }

  handleResize = debounce(() => {
    if (this.node) {
      this._setDimensions();
    }
  }, 250, {
    trailing: true,
  });

  handleOpen = (e) => {
    e.preventDefault();
    if (this.props.onToggleVisibility) {
      this.props.onToggleVisibility();
    } else {
      this.setState({ visible: !this.state.visible });
    }
  };

  handleClick = (index) => {
    this.props.onOpenMedia(this.props.media, index, this.props.lang);
  };

  handleRef = c => {
    this.node = c;
  };

  measuringWidth = false;

  updateWidthTracking () {
    const { cacheWidth, lazyLoad, media } = this.props;
    const measureWidth = Boolean(cacheWidth) ||
      ((!lazyLoad || !supportsAutoSizes) && media.some(hasResponsiveImage));
    if (measureWidth === this.measuringWidth) return;
    this.measuringWidth = measureWidth;

    if (measureWidth) {
      window.addEventListener('resize', this.handleResize, { passive: true });
      this._setDimensions();
    } else {
      window.removeEventListener('resize', this.handleResize);
      this.handleResize.cancel();
    }
  }

  _setDimensions () {
    const width = this.node.offsetWidth;

    // offsetWidth triggers a layout, so only calculate when we need to
    if (this.props.cacheWidth) {
      this.props.cacheWidth(width);
    }

    this.setState({
      width: width,
    });
  }

  render () {
    const { media, lang, sensitive, defaultWidth, autoplay, matchedFilters, showSpoilerButton, lazyLoad } = this.props;
    const { visible } = this.state;
    const width = this.state.width || defaultWidth;
    const autoSizes = lazyLoad && supportsAutoSizes;

    let children;

    const singleAspect = media.size === 1 ? getGalleryAspect(media.getIn([0, 'meta', 'small', 'aspect'])) : undefined;
    const style = { aspectRatio: singleAspect ? `${singleAspect}` : '3 / 2' };

    const size     = media.size;
    const uncached = media.every(attachment => attachment.get('type') === 'unknown');

    if (singleAspect) {
      children = <Item standalone autoplay={autoplay} onClick={this.handleClick} attachment={media.get(0)} lang={lang} displayWidth={width} visible={visible} lazyLoad={lazyLoad} autoSizes={autoSizes} />;
    } else {
      children = media.map((attachment, i) => <Item key={attachment.get('id')} autoplay={autoplay} onClick={this.handleClick} attachment={attachment} index={i} lang={lang} size={size} displayWidth={width} visible={visible || uncached} lazyLoad={lazyLoad} autoSizes={autoSizes} />);
    }

    return (
      <div className={getMediaGalleryClass(size)} style={style} ref={this.handleRef}>
        {children}

        {(!visible || uncached) && <SpoilerButton uncached={uncached} sensitive={sensitive} onClick={this.handleOpen} matchedFilters={matchedFilters} />}

        {showSpoilerButton && (
          <div className='media-gallery__actions'>
            <IconButton
              icon={EyeSlashIcon}
              size='xs'
              expandHitArea={3}
              variant='onMedia'
              className='media-gallery__actions__pill'
              onClick={this.handleOpen}
            >
              {visible
                ? <FormattedMessage id='media_gallery.hide' defaultMessage='Hide' />
                : <FormattedMessage
                    id='content_warning.media.show_short'
                    defaultMessage='Show media'
                  />
              }
            </IconButton>
          </div>
        )}
      </div>
    );
  }

}

export default MediaGallery;
