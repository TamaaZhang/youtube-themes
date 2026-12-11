// Reads YouTube's (hidden) DOM and returns plain data for outlook-ui.js.
// YouTube renames classes often, so rely on structure: custom element names,
// /watch?v=ID links and ytd-watch-flexy[video-id].
(() => {
  'use strict';

  const WEEKDAYS_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
  const AVATAR_COLORS = [
    '#1b4d7a', '#2b579a', '#1c5d58', '#5c3c6b',
    '#7a3b2e', '#365838', '#4a4e69', '#1e6091'
  ];
  const DURATION_RE = /^\d+(:\d{2}){1,2}$/;
  // Thumbnail / metadata badges that are not channel names or metadata.
  const BADGE_RE = /^(新片|New|LIVE|直播中|直播|4K|CC|HD|8K|VR180|360°|募款活動|Fundraiser|已觀看|Watched|會員專屬|Members only|合輯|Mix|播放清單|Playlist|立即觀看|Premiere|首播|電台|Radio)$/i;

  const itemNodeMap = new Map();

  function hashColor(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
  }

  function formatTimeParts(date) {
    if (!date || Number.isNaN(date.getTime())) {
      return { bucket: '今天', timeLabel: '剛剛', fullTimeLabel: '今天' };
    }
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 86400000);
    const startOfWeek = new Date(startOfToday.getTime() - 6 * 86400000);

    const hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const period = hours < 12 ? '上午' : '下午';
    const hour12 = String(hours % 12 || 12).padStart(2, '0');
    const hm = `${period} ${hour12}:${minutes}`;
    const wd = WEEKDAYS_ZH[date.getDay()];
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');

    let bucket = '更早';
    let timeLabel = `${yyyy}/${mm}/${dd}`;
    if (date >= startOfToday) {
      bucket = '今天';
      timeLabel = hm;
    } else if (date >= startOfYesterday) {
      bucket = '昨天';
      timeLabel = `${wd} ${hm}`;
    } else if (date >= startOfWeek) {
      bucket = '本週';
      timeLabel = `${wd} ${hm}`;
    }
    return { bucket, timeLabel, fullTimeLabel: `${wd} ${yyyy}/${mm}/${dd} ${hm}` };
  }

  // "3 天前" / "3 days ago" / "已串流 2 小時前" -> approximate Date.
  const REL_UNITS = [
    [/秒|second/i, 1000],
    [/分鐘|分钟|minute/i, 60000],
    [/小時|小时|hour/i, 3600000],
    [/天|day/i, 86400000],
    [/週|周|week/i, 7 * 86400000],
    [/個月|个月|month/i, 30 * 86400000],
    [/年|year/i, 365 * 86400000]
  ];

  function parseRelativeAge(text) {
    const m = (text || '').match(/(\d+)\s*(秒|分鐘|分钟|小時|小时|天|週|周|個月|个月|年|seconds?|minutes?|hours?|days?|weeks?|months?|years?)\s*(前|ago)/i);
    if (!m) return null;
    const unit = REL_UNITS.find(([re]) => re.test(m[2]));
    return unit ? new Date(Date.now() - Number(m[1]) * unit[1]) : null;
  }

  // "2026年12月4日" or "Dec 4, 2026" -> Date (noon, so the bucket is stable).
  function parseAbsoluteDate(text) {
    const zh = (text || '').match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
    if (zh) return new Date(Number(zh[1]), Number(zh[2]) - 1, Number(zh[3]), 12);
    const en = (text || '').match(/[A-Z][a-z]{2} \d{1,2}, \d{4}/);
    if (en) {
      const d = new Date(`${en[0]} 12:00`);
      if (!Number.isNaN(d.getTime())) return d;
    }
    return null;
  }

  function cleanText(s) {
    return (s || '').replace(/\s+/g, ' ').trim();
  }

  function videoIdFromHref(href) {
    const m = (href || '').match(/[?&]v=([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : null;
  }

  function postIdFor(videoId) {
    return `yt-${videoId}`;
  }

  function getPostDetailIdFromUrl() {
    if (location.pathname !== '/watch') return null;
    const v = new URLSearchParams(location.search).get('v');
    return v ? postIdFor(v) : null;
  }

  function isOnHomeFeed() {
    return location.pathname === '/';
  }

  function emailFor(channel, handle) {
    const local = (handle || channel || 'channel')
      .replace(/^@/, '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '') || 'channel';
    return `${local}@youtube.mail`;
  }

  function buildPost({ videoId, title, channel, handle, avatarUrl, metaParts, duration, date, rawRelTime, bodyText }) {
    const { bucket, timeLabel, fullTimeLabel } = formatTimeParts(date);
    const subject = title || `來自 ${channel || '頻道'} 的新影片`;
    const meta = metaParts.filter(Boolean).join(' · ');
    const previewBits = [channel, meta, duration ? `長度 ${duration}` : ''].filter(Boolean).join(' · ');
    return {
      id: postIdFor(videoId),
      videoId,
      author: channel || 'YouTube',
      email: emailFor(channel, handle),
      avatarLetter: ((channel || 'Y').replace(/^@/, '')[0] || 'Y').toUpperCase(),
      avatarColor: hashColor(channel || videoId),
      avatarUrl: avatarUrl || '',
      topicTag: '',
      url: `https://www.youtube.com/watch?v=${videoId}`,
      postHref: `/watch?v=${videoId}`,
      timestamp: date ? date.getTime() : Date.now(),
      rawRelTime: rawRelTime || '',
      bucket,
      timeLabel: date ? timeLabel : (rawRelTime || '剛剛'),
      fullTimeLabel: date ? fullTimeLabel : (rawRelTime || '今天'),
      subjectBase: subject.length > 68 ? `${subject.slice(0, 68)}…` : subject,
      fullTitle: subject,
      preview: (previewBits || '點擊以檢視完整內容').slice(0, 120),
      metaLine: meta,
      duration: duration || '',
      bodyText: bodyText || '',
      images: [],
      videos: [],
      linkCards: [],
      quotedPost: null,
      likeCount: '',
      replyCount: '',
      repostCount: '',
      shareCount: '',
      isLiked: false,
      hasMedia: false,
      hasReplyCountNum: 0,
      likeCountNum: 0,
      isAuthor: false,
      replyDepth: 0,
      parentAuthor: '',
      hasExpandReplies: false,
      expandRepliesLabel: ''
    };
  }

  function firstNamedLink(scope, selector) {
    return Array.from(scope.querySelectorAll(selector)).find((a) => cleanText(a.textContent)) || null;
  }

  function parseFeedItem(item) {
    if (item.querySelector('ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer')) return null;
    const link = Array.from(item.querySelectorAll('a[href*="/watch?v="]')).find((a) => videoIdFromHref(a.getAttribute('href')));
    if (!link) return null; // Shorts (/shorts/ID), posts, promos
    const videoId = videoIdFromHref(link.getAttribute('href'));

    const h3 = item.querySelector('h3');
    const titleEl = item.querySelector('#video-title');
    const title = cleanText(
      h3?.getAttribute('title') || titleEl?.getAttribute('title') || titleEl?.textContent || h3?.textContent || link.getAttribute('title')
    );

    const channelLink = firstNamedLink(item, 'a[href^="/@"], a[href^="/channel/"], a[href^="/c/"], a[href^="/user/"]');
    let channel = cleanText(channelLink?.textContent);
    const handle = (channelLink?.getAttribute('href') || '').match(/^\/(@[^/?]+)/)?.[1] || '';

    let duration = '';
    const lines = [];
    for (const raw of (item.innerText || '').split('\n')) {
      const line = cleanText(raw);
      if (!line || line === title || line === '•') continue;
      if (DURATION_RE.test(line)) {
        if (!duration) duration = line;
        continue;
      }
      if (BADGE_RE.test(line)) continue;
      lines.push(line);
    }
    if (!channel) channel = lines.shift() || '';
    const metaParts = lines.filter((l) => l !== channel).slice(0, 2);
    const relLine = metaParts.find((l) => parseRelativeAge(l)) || '';

    return buildPost({
      videoId,
      title,
      channel,
      handle,
      avatarUrl: '',
      metaParts,
      duration,
      date: parseRelativeAge(relLine),
      rawRelTime: relLine,
      bodyText: ''
    });
  }

  function scrapeFeed() {
    const home = document.querySelector('ytd-browse[page-subtype="home"]');
    if (!home || !isOnHomeFeed()) return [];
    const posts = [];
    const seen = new Set();
    for (const item of home.querySelectorAll('ytd-rich-item-renderer')) {
      const post = parseFeedItem(item);
      if (!post || seen.has(post.id)) continue;
      seen.add(post.id);
      itemNodeMap.set(post.id, item);
      posts.push(post);
    }
    return posts;
  }

  function longestText(nodes) {
    let best = '';
    for (const n of nodes) {
      const t = (n.textContent || '').trim();
      if (t.length > best.length) best = t;
    }
    return best;
  }

  function scrapeWatch(detailId) {
    const videoId = detailId.slice(3);
    const flexy = document.querySelector('ytd-watch-flexy');
    const meta = document.querySelector('ytd-watch-metadata');
    const title = cleanText(meta?.querySelector('h1')?.textContent);
    if (!flexy || flexy.getAttribute('video-id') !== videoId || !title) return null;

    // The avatar link comes first in #owner and has no text; take the named one.
    const channelLink = firstNamedLink(meta, 'ytd-channel-name a, #owner a[href^="/@"]');
    const channel = cleanText(channelLink?.textContent);
    const handle = (channelLink?.getAttribute('href') || '').match(/^\/(@[^/?]+)/)?.[1] || '';
    const avatarUrl = meta.querySelector('#owner img')?.src || '';

    const info = cleanText(meta.querySelector('#info-container #info, #info')?.textContent);
    const tooltip = cleanText(meta.querySelector('#description #tooltip')?.textContent);
    const date = parseAbsoluteDate(tooltip) || parseRelativeAge(info);
    const metaParts = info ? info.split(/\s{2,}|\s•\s/).map(cleanText).filter(Boolean) : [];

    const expander = meta.querySelector('#description-inline-expander');
    const description = expander ? longestText(expander.querySelectorAll('yt-attributed-string, yt-formatted-string')) : '';

    const player = document.querySelector('#movie_player video.html5-main-video, #movie_player video');
    const dur = player && Number.isFinite(player.duration) ? player.duration : 0;
    const duration = dur
      ? [Math.floor(dur / 3600), Math.floor((dur % 3600) / 60), Math.floor(dur % 60)]
          .filter((v, i) => v || i > 0)
          .map((v, i) => (i ? String(v).padStart(2, '0') : String(v)))
          .join(':')
      : '';

    return buildPost({
      videoId,
      title,
      channel,
      handle,
      avatarUrl,
      metaParts: metaParts.length ? metaParts : [tooltip].filter(Boolean),
      duration,
      date,
      rawRelTime: info,
      bodyText: description || '（創作者未提供影片說明）'
    });
  }

  function scrapePage() {
    const detailId = getPostDetailIdFromUrl();
    if (detailId) {
      const mainPost = scrapeWatch(detailId);
      if (!mainPost) return { mode: 'detail-loading', detailId, mainPost: null, replies: [] };
      return { mode: 'detail', sidebar: null, detailId, mainPost, replies: [] };
    }
    return { mode: 'feed', sidebar: null, detailId: null, posts: scrapeFeed() };
  }

  // Use YouTube's own link so navigation stays in-app (SPA, keeps autoplay).
  function navigateToPostDetail(post) {
    if (!post?.videoId) return false;
    const item = itemNodeMap.get(post.id);
    const link = item && document.contains(item)
      ? Array.from(item.querySelectorAll('a[href*="/watch?v="]')).find((a) => videoIdFromHref(a.getAttribute('href')) === post.videoId)
      : null;
    if (link) {
      link.click();
      return true;
    }
    location.href = post.url;
    return true;
  }

  function navigateToHomeFeed() {
    const logo = document.querySelector('ytd-topbar-logo-renderer a, a#logo, ytd-guide-entry-renderer a[href="/"]');
    if (logo && !logo.closest('#to-outlook-root')) {
      logo.click();
      return true;
    }
    location.href = '/';
    return true;
  }

  function navigateBackToFeed() {
    return navigateToHomeFeed();
  }

  function triggerFeedScrollLoad() {
    const cont = document.querySelector('ytd-browse[page-subtype="home"] ytd-continuation-item-renderer');
    if (cont) cont.scrollIntoView({ block: 'end' });
    else window.scrollBy({ top: Math.max(window.innerHeight * 1.4, 900), behavior: 'auto' });
  }

  function getMainVideo() {
    return document.querySelector('#movie_player video.html5-main-video') || document.querySelector('#movie_player video');
  }

  function isAdShowing() {
    return Boolean(document.querySelector('#movie_player.ad-showing'));
  }

  // Threads-only features the UI still calls; YouTube has no equivalent here.
  const unsupported = () => false;

  window.TO_PARSER = {
    scrapePage,
    triggerAction: unsupported,
    triggerExpandSubReplies: () => ({ ok: false }),
    loadMoreReplies: unsupported,
    navigateToPostDetail,
    navigateBackToFeed,
    navigateToHomeFeed,
    isOnHomeFeed,
    triggerFeedScrollLoad,
    triggerNativeCreate: unsupported,
    getPostDetailIdFromUrl,
    openSidebarItem: unsupported,
    followSidebarSuggestion: unsupported,
    getMainVideo,
    isAdShowing
  };
})();
