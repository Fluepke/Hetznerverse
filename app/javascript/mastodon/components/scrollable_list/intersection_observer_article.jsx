import PropTypes from 'prop-types';
import { cloneElement, Component } from 'react';

import getRectFromEntry from '../../features/ui/util/get_rect_from_entry';
import scheduleIdleTask from '../../features/ui/util/schedule_idle_task';
import { Article } from './components';

// Diff these props in the "unrendered" state
const updateOnPropsForUnrendered = ['id', 'index', 'listLength', 'cachedHeight'];

export default class IntersectionObserverArticle extends Component {

  static propTypes = {
    intersectionObserverWrapper: PropTypes.object.isRequired,
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    index: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    listLength: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    saveHeightKey: PropTypes.string,
    cachedHeight: PropTypes.number,
    onHeightChange: PropTypes.func,
    children: PropTypes.node,
  };

  state = {
    isHidden: false, // set to true in requestIdleCallback to trigger un-render
  };

  shouldComponentUpdate (nextProps, nextState) {
    const isUnrendered = !this.state.isIntersecting && (this.state.isHidden || this.props.cachedHeight);
    const willBeUnrendered = !nextState.isIntersecting && (nextState.isHidden || nextProps.cachedHeight);
    if (!!isUnrendered !== !!willBeUnrendered) {
      // If we're going from rendered to unrendered (or vice versa) then update
      return true;
    }
    // If we are and remain hidden, diff based on props
    if (isUnrendered) {
      return !updateOnPropsForUnrendered.every(prop => nextProps[prop] === this.props[prop]);
    }
    // Else, assume the children have changed
    return true;
  }

  componentDidMount () {
    const { intersectionObserverWrapper, id } = this.props;

    intersectionObserverWrapper.observe(
      id,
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
    const { intersectionObserverWrapper, id } = this.props;
    intersectionObserverWrapper.unobserve(id, this.node);

    this.componentMounted = false;
  }

  handleIntersection = (entry) => {
    this.entry = entry;
    this.setState({ isIntersecting: entry.isIntersecting, isHidden: false });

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
    const { children, id, index, listLength } = this.props;
    const height = this.getPlaceholderHeight();

    if (height) {
      return (
        <Article
          ref={this.handleRef}
          aria-posinset={index + 1}
          aria-setsize={listLength}
          style={{ height, opacity: 0, overflow: 'hidden', overflowAnchor: 'none' }}
          data-id={id}
        >
          {children && cloneElement(children, { hidden: true })}
        </Article>
      );
    }

    return (
      <Article ref={this.handleRef} aria-posinset={index + 1} aria-setsize={listLength} data-id={id}>
        {children && cloneElement(children, { hidden: false })}
      </Article>
    );
  }

}
