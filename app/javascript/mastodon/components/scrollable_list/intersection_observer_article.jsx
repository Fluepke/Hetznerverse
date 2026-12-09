import PropTypes from 'prop-types';
import { cloneElement, Component } from 'react';

import { weakMapMemoize } from '@reduxjs/toolkit';

import getRectFromEntry from '../../features/ui/util/get_rect_from_entry';
import scheduleIdleTask from '../../features/ui/util/schedule_idle_task';
import { Article } from './components';

const articleProps = ['id', 'index', 'setSize'];
// Position changes update the article's ARIA metadata without changing its contents.
const getArticleContents = weakMapMemoize((children, hidden) => children && cloneElement(children, { hidden }));

export default class IntersectionObserverArticle extends Component {

  static propTypes = {
    intersectionObserverWrapper: PropTypes.object.isRequired,
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    index: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    setSize: PropTypes.number,
    saveHeightKey: PropTypes.string,
    cachedHeight: PropTypes.number,
    onHeightChange: PropTypes.func,
    children: PropTypes.node,
  };

  state = {
    isIntersecting: false,
    isHidden: false, // set to true in requestIdleCallback to trigger un-render
  };

  shouldComponentUpdate (nextProps, nextState) {
    const isUnrendered = !this.state.isIntersecting && (this.state.isHidden || !!this.props.cachedHeight);
    const willBeUnrendered = !nextState.isIntersecting && (nextState.isHidden || !!nextProps.cachedHeight);
    if (isUnrendered !== willBeUnrendered || articleProps.some(prop => nextProps[prop] !== this.props[prop])) {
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

    intersectionObserverWrapper.observe(
      this.node,
      this.handleIntersection,
      this.handleResize,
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

  componentDidUpdate () {}

  componentWillUnmount () {
    const { intersectionObserverWrapper } = this.props;
    intersectionObserverWrapper.unobserve(this.node);

    this.componentMounted = false;
  }

  handleIntersection = (entry) => {
    const wasIntersecting = this.entry?.isIntersecting ?? false;
    this.entry = entry;
    if (entry.isIntersecting !== wasIntersecting) {
      this.setState({ isIntersecting: entry.isIntersecting, isHidden: false });
    }

    if (!this.intersectionUpdateScheduled) {
      this.intersectionUpdateScheduled = true;
      scheduleIdleTask(this.updateAfterIntersection);
    }
  };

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
    const { children, id, index, setSize } = this.props;
    const height = this.getPlaceholderHeight();

    if (height) {
      return (
        <Article
          ref={this.handleRef}
          aria-posinset={index + 1}
          aria-setsize={setSize}
          style={{ height, opacity: 0, overflow: 'hidden', overflowAnchor: 'none' }}
          data-id={id}
        >
          {getArticleContents(children, true)}
        </Article>
      );
    }

    return (
      <Article ref={this.handleRef} aria-posinset={index + 1} aria-setsize={setSize} data-id={id}>
        {getArticleContents(children, false)}
      </Article>
    );
  }

}
