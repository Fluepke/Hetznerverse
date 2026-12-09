import PropTypes from 'prop-types';
import { cloneElement, Component } from 'react';

import { weakMapMemoize } from '@reduxjs/toolkit';

import getRectFromEntry from '../../features/ui/util/get_rect_from_entry';
import scheduleIdleTask from '../../features/ui/util/schedule_idle_task';
import { Article } from './components';
import { MeasuringArticleContext } from './measurement_context';

const getArticleContents = weakMapMemoize((children, hidden) => children && cloneElement(children, { hidden }));
const OFFSCREEN_GRACE_MS = 250;

export default class IntersectionObserverArticle extends Component {

  static propTypes = {
    intersectionObserverWrapper: PropTypes.object.isRequired,
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    saveHeightKey: PropTypes.string,
    cachedHeight: PropTypes.number,
    onHeightChange: PropTypes.func,
    children: PropTypes.node,
  };

  state = {
    isIntersecting: false,
    isHidden: false, // set to true in requestIdleCallback to trigger un-render
  };

  hideTimeout = null;

  shouldComponentUpdate (nextProps, nextState) {
    const isUnrendered = !this.state.isIntersecting && (this.state.isHidden || !!this.props.cachedHeight);
    const willBeUnrendered = !nextState.isIntersecting && (nextState.isHidden || !!nextProps.cachedHeight);
    if (isUnrendered !== willBeUnrendered ||
        nextProps.id !== this.props.id ||
        nextState.isIntersecting !== this.state.isIntersecting) {
      return true;
    }

    if (isUnrendered) {
      return nextProps.cachedHeight !== this.props.cachedHeight;
    }

    // Height-cache updates do not change the rendered contents of a visible post.
    return nextProps.children !== this.props.children;
  }

  componentDidMount () {
    const { intersectionObserverWrapper } = this.props;
    this.observingSize = !this.node.style.height;

    intersectionObserverWrapper.observe(
      this.node,
      this.handleIntersection,
      this.handleResize,
      this.observingSize,
    );

    this.componentMounted = true;
  }

  getSnapshotBeforeUpdate () {
    const height = this.getPlaceholderHeight();

    if (height && this.node.style.height !== height) {
      // Reserve the article's height before React replaces its contents.
      this.node.style.height = height;
    }

    return null;
  }

  componentDidUpdate () {
    const observeSize = !this.node.style.height;
    if (this.observingSize !== observeSize) {
      // Only real content can change the height to use for a placeholder.
      this.observingSize = observeSize;
      this.props.intersectionObserverWrapper.setSizeObserved(this.node, observeSize);
    }
  }

  componentWillUnmount () {
    clearTimeout(this.hideTimeout);
    const { intersectionObserverWrapper } = this.props;
    intersectionObserverWrapper.unobserve(this.node);

    this.componentMounted = false;
  }

  handleIntersection = (entry) => {
    const wasIntersecting = this.entry?.isIntersecting ?? false;
    this.entry = entry;

    if (wasIntersecting && !entry.isIntersecting) {
      // Avoid replacing a post with a placeholder during a quick reversal.
      this.hideTimeout = setTimeout(this.hideAfterLeaving, OFFSCREEN_GRACE_MS);
      return;
    }

    if (entry.isIntersecting && this.hideTimeout !== null) {
      clearTimeout(this.hideTimeout);
      this.hideTimeout = null;
    } else if (entry.isIntersecting !== wasIntersecting) {
      this.updateVisibility(entry);
    }

    // A cached offscreen placeholder has no rendered content to measure.
    if (entry.isIntersecting || !this.node.style.height) {
      this.scheduleIntersectionUpdate();
    }
  };

  hideAfterLeaving = () => {
    this.hideTimeout = null;
    this.updateVisibility(this.entry);
    this.scheduleIntersectionUpdate();
  };

  updateVisibility (entry) {
    this.setState({ isIntersecting: entry.isIntersecting, isHidden: false });
  }

  scheduleIntersectionUpdate () {
    if (this.intersectionUpdateScheduled) return;
    // A real measurement that matches the saved height needs no cache update.
    if (this.measuredHeight > 0 && this.measuredHeight === this.props.cachedHeight) return;

    this.intersectionUpdateScheduled = true;
    scheduleIdleTask(this.updateAfterIntersection);
  }

  handleResize = (height) => {
    // The inline height belongs to the placeholder. Keep the last real measurement.
    if (this.node && !this.node.style.height) {
      this.measuredHeight = height;
    }
  };

  updateAfterIntersection = () => {
    this.intersectionUpdateScheduled = false;
    if (!this.componentMounted) {
      return;
    }

    const { onHeightChange, saveHeightKey, id, cachedHeight } = this.props;
    this.height = this.measuredHeight ?? getRectFromEntry(this.entry).height;

    if (onHeightChange && saveHeightKey && this.height !== cachedHeight) {
      onHeightChange(saveHeightKey, id, this.height);
    }

    // Measure before replacing offscreen content with its placeholder.
    if (!this.entry.isIntersecting) {
      this.setState((state) => state.isIntersecting || state.isHidden ? null : { isHidden: true });
    }
  };

  handleRef = (node) => {
    this.node = node;
  };

  getPlaceholderHeight () {
    const { cachedHeight } = this.props;
    const { isIntersecting, isHidden } = this.state;

    if (isIntersecting || !(isHidden || cachedHeight)) {
      return null;
    }

    return `${this.measuredHeight || this.height || cachedHeight}px`;
  }

  render () {
    const { children, id } = this.props;
    const height = this.getPlaceholderHeight();
    const contents = (
      <MeasuringArticleContext.Provider value={!height && !this.state.isIntersecting}>
        {getArticleContents(children, !!height)}
      </MeasuringArticleContext.Provider>
    );

    if (height) {
      // The measured height already determines the placeholder's size.
      return (
        <Article
          ref={this.handleRef}
          style={{
            height,
            opacity: 0,
            overflow: 'hidden',
            overflowAnchor: 'none',
            contain: 'size layout',
          }}
          data-id={id}
        >
          {contents}
        </Article>
      );
    }

    return (
      <Article ref={this.handleRef} data-id={id}>
        {contents}
      </Article>
    );
  }

}
