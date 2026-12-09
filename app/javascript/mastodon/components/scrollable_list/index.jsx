import PropTypes from 'prop-types';
import { Children, cloneElement, forwardRef, PureComponent } from 'react';

import { useLocation } from 'react-router-dom';

import { lruMemoize } from '@reduxjs/toolkit';
import { List as ImmutableList } from 'immutable';
import { connect } from 'react-redux';

import { throttle } from 'lodash';

import { ScrollContainer } from 'mastodon/containers/scroll_container';

import IntersectionObserverArticleContainer from '../../containers/intersection_observer_article_container';
import { attachFullscreenListener, detachFullscreenListener, isFullscreen } from '../../features/ui/util/fullscreen';
import IntersectionObserverWrapper from '../../features/ui/util/intersection_observer_wrapper';

import { LoadMore } from '../load_more';
import { LoadPending } from '../load_pending';
import { LoadingIndicator } from '../loading_indicator';
import { Scrollable, ItemList } from './components';

const articleSelector = 'article[data-id]';
const pagingDistance = 400;

/**
 *
 * @param {import('mastodon/store').RootState} state
 * @param {{ scrollKey: string }} props
 */
const mapStateToProps = (state, { scrollKey }) => {
  return {
    preventScroll: scrollKey === state.dropdownMenu.scrollKey,
  };
};

class ScrollableList extends PureComponent {

  static propTypes = {
    keyedChildren: PropTypes.bool,
    scrollKey: PropTypes.string.isRequired,
    locationKey: PropTypes.string,
    onLoadMore: PropTypes.func,
    onLoadPending: PropTypes.func,
    onScrollToTop: PropTypes.func,
    onScroll: PropTypes.func,
    trackScroll: PropTypes.bool,
    isLoading: PropTypes.bool,
    showLoading: PropTypes.bool,
    hasMore: PropTypes.bool,
    numPending: PropTypes.number,
    prepend: PropTypes.node,
    append: PropTypes.node,
    alwaysPrepend: PropTypes.bool,
    emptyMessage: PropTypes.node,
    children: PropTypes.node,
    bindToDocument: PropTypes.bool,
    preventScroll: PropTypes.bool,
    noSnippet: PropTypes.bool,
    footer: PropTypes.node,
    className: PropTypes.string,
  };

  static defaultProps = {
    trackScroll: true,
  };

  state = {
    fullscreen: null,
    cachedMediaWidth: 250, // Default media/card width using default Mastodon theme
  };

  intersectionObserverWrapper = new IntersectionObserverWrapper();
  articlePositions = new WeakMap();

  canLoadMore () {
    const { hasMore, isLoading, onLoadMore } = this.props;
    return hasMore && !isLoading && !!onLoadMore;
  }

  handleScroll = throttle((event) => {
    if (this.scrollCheckFrame != null || this.scrollCheckTask != null) return;
    if (!this.props.onScroll && !this.props.onScrollToTop && !this.canLoadMore()) return;

    // Keep mount and background checks independent of animation frames.
    if (!event || document.hidden) {
      this.updateScrollState();
      return;
    }

    // Let this frame's scroll handlers and rendering settle before reading layout.
    this.scrollCheckFrame = requestAnimationFrame(() => {
      this.scrollCheckFrame = null;
      this.scrollCheckTask = setTimeout(this.updateScrollState, 0);
    });
  }, 150, {
    trailing: true,
  });

  updateScrollState = () => {
    this.scrollCheckTask = null;
    if (!this.node) return;

    const { onScrollToTop, onScroll } = this.props;
    const canLoadMore = this.canLoadMore() && (!this.pagingFar || document.hidden);
    if (!canLoadMore && !onScrollToTop && !onScroll) return;

    const scrollTop = this.getScrollTop();
    if (canLoadMore) this.checkPagingDistance(scrollTop);

    if (scrollTop < 100 && onScrollToTop) {
      onScrollToTop();
    } else if (onScroll) {
      onScroll();
    }
  };

  checkPagingDistance (scrollTop) {
    if (scrollTop > 0 && this.getScrollHeight() - scrollTop - this.getClientHeight() < pagingDistance) {
      this.props.onLoadMore();
    }
  }

  _getScrollingElement = () => {
    if (this.props.bindToDocument) {
      return (document.scrollingElement || document.body);
    } else {
      return this.node;
    }
  };

  setScrollTop = newScrollTop => {
    if (this.getScrollTop() !== newScrollTop) {
      this._getScrollingElement().scrollTop = newScrollTop;
    }
  };

  componentDidMount () {
    this.updateArticlePositions();
    this.attachScrollListener();
    this.attachIntersectionObserver();
    this.updatePagingObserver();

    attachFullscreenListener(this.onFullScreenChange);

    // Handle initial scroll position
    this.handleScroll();
  }

  getScrollPosition = () => {
    if (this.node && this.getScrollTop() > 0) {
      return { height: this.getScrollHeight(), top: this.getScrollTop() };
    } else {
      return null;
    }
  };

  getScrollTop = () => {
    return this._getScrollingElement().scrollTop;
  };

  getScrollHeight = () => {
    return this._getScrollingElement().scrollHeight;
  };

  getClientHeight = () => {
    return this._getScrollingElement().clientHeight;
  };

  updateScrollBottom = (snapshot) => {
    const newScrollTop = this.getScrollHeight() - snapshot;

    this.setScrollTop(newScrollTop);
  };

  getAnchorNear (article, viewportTop, viewportBottom) {
    if (!article || article.parentElement !== this.listNode) return null;

    const top = article.getBoundingClientRect().top;
    if (top < viewportTop) {
      const next = article.nextElementSibling;
      if (next?.matches(articleSelector)) {
        const nextTop = next.getBoundingClientRect().top;
        if (nextTop >= viewportTop && nextTop < viewportBottom) return next;
      }
    } else if (top < viewportBottom) {
      const previous = article.previousElementSibling;
      if (previous?.matches(articleSelector) &&
          previous.getBoundingClientRect().top < viewportTop) return article;
    }

    return null;
  }

  getVisibleAnchorArticle () {
    if (!this.listNode?.childElementCount) return null;
    const viewport = this.props.bindToDocument ? null : this.node.getBoundingClientRect();
    const viewportTop = viewport?.top ?? 0;
    const viewportBottom = viewport?.bottom ?? window.innerHeight;

    const cached = this.getAnchorNear(this.anchorArticle, viewportTop, viewportBottom);
    if (cached) return cached;

    // The observer can lag behind a scroll event. Use its first article as a
    // hint, then check its live geometry before skipping the binary search.
    const intersecting = this.intersectionObserverWrapper.intersecting;
    if (intersecting?.size) {
      let firstArticle;
      let firstPosition = Infinity;
      for (const article of intersecting) {
        const position = this.articlePositions.get(article);
        if (position < firstPosition) {
          firstArticle = article;
          firstPosition = position;
        }
      }
      if (firstArticle !== this.anchorArticle) {
        const observed = this.getAnchorNear(firstArticle, viewportTop, viewportBottom);
        if (observed) return observed;
      }
    }

    // Exclude the pending banner and loading controls from the ordered range.
    const children = this.listNode.children;
    let first = 0;
    let last = children.length - 1;
    while (first <= last && !children[first].matches(articleSelector)) first++;
    while (last >= first && !children[last].matches(articleSelector)) last--;
    if (first > last) return null;

    let low = first;
    let high = last + 1;
    let anchorTop = viewportBottom;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      const top = children[middle].getBoundingClientRect().top;
      if (top < viewportTop) {
        low = middle + 1;
      } else {
        high = middle;
        anchorTop = top;
      }
    }

    if (anchorTop < viewportBottom) {
      return children[low];
    }
    return children[Math.max(first, low - 1)];
  }

  getSnapshotBeforeUpdate (prevProps) {
    const firstItemChanged = this.getFirstChildKey(prevProps) !== this.getFirstChildKey(this.props);
    const pendingChanged = (prevProps.numPending > 0) !== (this.props.numPending > 0);

    if (!this.node || !(pendingChanged || firstItemChanged)) {
      return null;
    }

    const loadedPending = firstItemChanged && pendingChanged && prevProps.numPending > 0;

    // At the top, show live arrivals and the pending button without scrolling.
    // Keep an open menu or the reader's place when they explicitly load pending posts.
    const scrollTop = this.getScrollTop();
    if (scrollTop === 0 && !this.props.preventScroll && !loadedPending) {
      return null;
    }

    const article = this.getVisibleAnchorArticle();
    this.anchorArticle = article;

    if (article) {
      return { article, top: article.offsetTop, scrollTop };
    }

    return null;
  }

  componentDidUpdate (prevProps, prevState, snapshot) {
    this.updatePagingObserver();
    if (this.listNode !== this.positionedList ||
        this.props.children !== prevProps.children ||
        this.props.hasMore !== prevProps.hasMore ||
        Boolean(this.props.onLoadMore) !== Boolean(prevProps.onLoadMore)) {
      this.updateArticlePositions();
    }

    // Measure the change above the posts. Loading pending items can also
    // remove old posts at the bottom, changing the total height independently.
    if (this.listNode && snapshot?.article.parentElement === this.listNode) {
      // Use the pre-update scroll position. The browser may already have
      // applied its own scroll anchoring by the time React commits.
      const { article } = snapshot;
      const top = article.offsetTop;
      this.setScrollTop(snapshot.scrollTop + top - snapshot.top);
      this.keepAnchorThroughNextPaint(article, top);
    } else if (this.anchorArticle?.parentElement !== this.listNode) {
      this.anchorArticle = null;
    }
  }

  keepAnchorThroughNextPaint (article, committedTop) {
    cancelAnimationFrame(this.anchorFrame);
    let expectedScrollTop = this.getScrollTop();
    let top = committedTop;
    let framesLeft = 2;

    const correct = () => {
      if (article.parentElement !== this.listNode || this.getScrollTop() !== expectedScrollTop) return;

      // An edited post above the anchor can finish resizing after this commit.
      const nextTop = article.offsetTop;
      if (nextTop !== top) {
        this.setScrollTop(expectedScrollTop + nextTop - top);
        expectedScrollTop = this.getScrollTop();
        top = nextTop;
      }

      if (--framesLeft > 0) this.anchorFrame = requestAnimationFrame(correct);
    };

    this.anchorFrame = requestAnimationFrame(correct);
  }

  cacheMediaWidth = (width) => {
    if (width && this.state.cachedMediaWidth !== width) {
      this.setState({ cachedMediaWidth: width });
    }
  };

  componentWillUnmount () {
    cancelAnimationFrame(this.anchorFrame);
    cancelAnimationFrame(this.scrollCheckFrame);
    clearTimeout(this.scrollCheckTask);
    this.handleScroll.cancel();
    this.detachScrollListener();
    this.detachIntersectionObserver();
    this.pagingObserver?.disconnect();

    detachFullscreenListener(this.onFullScreenChange);
  }

  onFullScreenChange = () => {
    this.setState({ fullscreen: isFullscreen() });
  };

  attachIntersectionObserver () {
    let nodeOptions = {
      root: this.node,
      rootMargin: '300% 0px',
    };

    this.intersectionObserverWrapper
      .connect(this.props.bindToDocument ? {} : nodeOptions, this.props.bindToDocument);
  }

  detachIntersectionObserver () {
    this.intersectionObserverWrapper.disconnect();
  }

  updatePagingObserver () {
    const root = this.props.bindToDocument ? null : this.node;
    const target = this.pagingButton;
    if (root === this.pagingRoot && target === this.pagingTarget) return;

    this.pagingObserver?.disconnect();
    this.pagingObserver = null;
    this.pagingFar = false;
    this.pagingRoot = root;
    this.pagingTarget = target;
    if (!target || !this.node) return;

    this.pagingObserver = new IntersectionObserver(([entry], observer) => {
      if (observer !== this.pagingObserver || !entry) return;
      const wasFar = this.pagingFar;
      this.pagingFar = !!entry.rootBounds && entry.boundingClientRect.top > entry.rootBounds.bottom;

      // Recheck without waiting for the scroll throttle if a fast jump arrived
      // before its observation. A pending scroll check can do the same work.
      if (wasFar && !this.pagingFar && this.canLoadMore() &&
          this.scrollCheckFrame == null && this.scrollCheckTask == null) {
        this.checkPagingDistance(this.getScrollTop());
      }
    }, { root, rootMargin: `0px 0px ${pagingDistance}px` });
    this.pagingObserver.observe(target);
  }

  attachScrollListener () {
    if (this.props.bindToDocument) {
      document.addEventListener('scroll', this.handleScroll);
    } else {
      this.node.addEventListener('scroll', this.handleScroll);
    }
  }

  detachScrollListener () {
    if (this.props.bindToDocument) {
      document.removeEventListener('scroll', this.handleScroll);
    } else if (this.node) {
      this.node.removeEventListener('scroll', this.handleScroll);
    }
  }

  getFirstChildKey (props) {
    const { children } = props;
    let firstChild     = children;

    if (children instanceof ImmutableList) {
      firstChild = children.get(0);
    } else if (Array.isArray(children)) {
      firstChild = children[0];
    }

    return firstChild && firstChild.key;
  }

  setRef = (c) => {
    this.node = c;
  };

  setListRef = (node) => {
    this.listNode = node;
  };

  setPagingButton = (node) => {
    this.pagingButton = node;
  };

  updateArticlePositions () {
    this.positionedList = this.listNode;
    if (!this.listNode) return;

    const { children, hasMore, keyedChildren, onLoadMore } = this.props;
    // A paginated feed does not know its total until the last page arrives.
    let size = '-1';
    if (!hasMore || !onLoadMore) {
      size = String(keyedChildren && children ? children.length : Children.count(children));
    }
    const sizeChanged = size !== this.articleSetSize;
    this.articleSetSize = size;

    // Keep the ARIA metadata in DOM order without rendering each article again.
    let position = 0;
    for (const article of this.listNode.children) {
      if (!this.intersectionObserverWrapper.isObserved(article)) continue;

      position++;
      const previous = this.articlePositions.get(article);
      if (previous !== position) {
        this.articlePositions.set(article, position);
        article.setAttribute('aria-posinset', String(position));
      }
      if (sizeChanged || previous === undefined) article.setAttribute('aria-setsize', size);
    }
  }

  handleLoadMore = e => {
    e.preventDefault();
    this.props.onLoadMore();
  };

  handleLoadPending = e => {
    e.preventDefault();
    this.props.onLoadPending();
  };

  getArticleChild = lruMemoize((cachedMediaWidth) => {
    const clones = new WeakMap();
    return (child) => {
      let clone = clones.get(child);
      if (!clone) {
        clone = cloneElement(child, {
          getScrollPosition: this.getScrollPosition,
          updateScrollBottom: this.updateScrollBottom,
          cachedMediaWidth,
          cacheMediaWidth: this.cacheMediaWidth,
        });
        clones.set(child, clone);
      }
      return clone;
    };
  });

  getArticleElement = lruMemoize((saveHeightKey, cachedMediaWidth) => {
    const cloneChild = this.getArticleChild(cachedMediaWidth);
    // Keep article props stable when other posts are inserted or removed.
    const articles = new WeakMap();
    return (child) => {
      let article = articles.get(child);
      if (!article) {
        article = (
          <IntersectionObserverArticleContainer
            key={child.key}
            id={child.key}
            intersectionObserverWrapper={this.intersectionObserverWrapper}
            saveHeightKey={saveHeightKey}
          >
            {cloneChild(child)}
          </IntersectionObserverArticleContainer>
        );
        articles.set(child, article);
      }
      return article;
    };
  });

  getArticles = lruMemoize((children, saveHeightKey, cachedMediaWidth, keyedChildren) => {
    const getArticle = this.getArticleElement(saveHeightKey, cachedMediaWidth);
    if (keyedChildren && children) {
      // StatusList supplies a flat list of keyed elements. Keep the cached wrappers.
      return children.map(getArticle);
    }

    return Children.map(children, getArticle);
  });

  render () {
    const { children, keyedChildren, scrollKey, locationKey, className, trackScroll, showLoading, isLoading, hasMore, numPending, prepend, alwaysPrepend, append, footer, emptyMessage, onLoadMore, noSnippet } = this.props;
    const { fullscreen, cachedMediaWidth } = this.state;
    const canPage = !!(hasMore && onLoadMore);
    const saveHeightKey = trackScroll ? `${locationKey}:${scrollKey}` : null;
    const articles = showLoading ? null : this.getArticles(children, saveHeightKey, cachedMediaWidth, keyedChildren);

    const loadMore     = canPage ? <LoadMore ref={this.setPagingButton} visible={!isLoading} onClick={this.handleLoadMore} /> : null;
    const loadPending  = (numPending > 0) ? <LoadPending count={numPending} onClick={this.handleLoadPending} /> : null;
    let scrollableArea = null;

    if (showLoading) {
      scrollableArea = (
        <Scrollable ref={this.setRef} data-nosnippet={noSnippet}>
          {prepend}

          <ItemList isLoading />

          {footer}
        </Scrollable>
      );
    } else if (isLoading || articles?.length > 0 || numPending > 0 || hasMore || !emptyMessage) {
      scrollableArea = (
        <Scrollable fullscreen={fullscreen} ref={this.setRef} data-nosnippet={noSnippet}>
          {prepend}

          <ItemList ref={this.setListRef} className={className}>
            {loadPending}

            {articles}

            {loadMore}

            {!hasMore && append}
          </ItemList>

          {footer}
        </Scrollable>
      );
    } else {
      scrollableArea = (
        <Scrollable fullscreen={fullscreen} ref={this.setRef} data-nosnippet={noSnippet}>
          {alwaysPrepend && prepend}

          <div className='empty-column-indicator'>
            <span>{emptyMessage}</span>
          </div>

          {footer}
        </Scrollable>
      );
    }

    if (trackScroll) {
      return (
        <ScrollContainer scrollKey={scrollKey} childRef={this.setRef}>
          {scrollableArea}
        </ScrollContainer>
      );
    } else {
      return scrollableArea;
    }
  }

}

const ConnectedScrollableList = connect(mapStateToProps, null, null, { forwardRef: true })(ScrollableList);

/**
 * @param {Omit<import('react').ComponentPropsWithoutRef<typeof ConnectedScrollableList>, 'locationKey'>} props
 * @param {import('react').ForwardedRef<ScrollableList>} ref
 */
function ScrollableListWithLocation(props, ref) {
  const { key } = useLocation();
  return <ConnectedScrollableList {...props} locationKey={key} ref={ref} />;
}

export default forwardRef(ScrollableListWithLocation);
