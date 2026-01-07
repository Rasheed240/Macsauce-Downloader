// injected.js - Universal media interceptor for grabTheSauce

(function() {
  'use strict';

  console.log('grabTheSauce: Injected script starting...');

  const detectedUrls = new Set();

  // Intercept XMLHttpRequest
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    this._url = url;
    this._method = method;
    return originalOpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function(...args) {
    const self = this;

    this.addEventListener('readystatechange', function() {
      if (this.readyState === 4) {
        const url = self._url;
        if (url && isMediaUrl(url)) {
          notifyMediaFound(url);
        }
      }
    });

    return originalSend.call(this, ...args);
  };

  // Intercept fetch API
  const originalFetch = window.fetch;
  window.fetch = function(...args) {
    const url = typeof args[0] === 'string' ? args[0] : args[0]?.url;

    if (url && isMediaUrl(url)) {
      notifyMediaFound(url);
    }

    return originalFetch.apply(this, args);
  };

  // Intercept video/audio src setter
  const videoProto = HTMLMediaElement.prototype;
  const originalSrcDescriptor = Object.getOwnPropertyDescriptor(videoProto, 'src');

  if (originalSrcDescriptor && originalSrcDescriptor.set) {
    Object.defineProperty(videoProto, 'src', {
      set: function(value) {
        if (value && isMediaUrl(value)) {
          notifyMediaFound(value);
        }
        return originalSrcDescriptor.set.call(this, value);
      },
      get: originalSrcDescriptor.get
    });
  }

  // Check if URL is media
  function isMediaUrl(url) {
    if (!url || typeof url !== 'string') return false;

    // Skip images and thumbnails
    const skipPatterns = [
      /\.(jpg|jpeg|png|gif|webp|svg|ico|bmp)(\?|$)/i,
      /thumbnail/i,
      /preview/i,
      /\/vi\//i,
      /\/sb\d+\//i
    ];

    if (skipPatterns.some(pattern => pattern.test(url))) {
      return false;
    }

    // Check for video/audio patterns
    const mediaPatterns = [
      // Video formats
      /\.(mp4|webm|mkv|avi|mov|flv|wmv|m4v|3gp)(\?|$|&)/i,
      // Audio formats
      /\.(mp3|wav|aac|flac|m4a|opus|ogg|weba)(\?|$|&)/i,
      // Streaming formats
      /\.(m3u8|mpd|ts)(\?|$|&)/i,
      // Video streaming patterns
      /\/videoplayback\?/i,
      /googlevideo\.com/i,
      /mime=(video|audio)/i,
      // CDN patterns (generic, not site-specific)
      /-cdn.*\.(mp4|m3u8)/i,
      /cdn.*video/i,
      /stream.*\.(mp4|m3u8)/i
    ];

    return mediaPatterns.some(pattern => pattern.test(url));
  }

  function notifyMediaFound(url) {
    if (detectedUrls.has(url)) return;
    detectedUrls.add(url);

    console.log('grabTheSauce: Media detected:', url.substring(0, 100));

    window.postMessage({
      type: 'MEDIA_XHR_DETECTED',
      url: url
    }, '*');
  }

  // Monitor network activity
  if (window.PerformanceObserver) {
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.initiatorType === 'xmlhttprequest' || entry.initiatorType === 'fetch') {
            const url = entry.name;
            if (isMediaUrl(url)) {
              notifyMediaFound(url);
            }
          }
        }
      });

      observer.observe({ entryTypes: ['resource'] });
    } catch (e) {
      console.debug('PerformanceObserver error:', e);
    }
  }

  // Scan existing media elements
  function scanExistingMedia() {
    document.querySelectorAll('video, audio').forEach(media => {
      const src = media.src || media.currentSrc;
      if (src && isMediaUrl(src)) {
        notifyMediaFound(src);
      }

      media.querySelectorAll('source').forEach(source => {
        if (source.src && isMediaUrl(source.src)) {
          notifyMediaFound(source.src);
        }
      });
    });
  }

  // Monitor DOM for new media elements
  const domObserver = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType === 1) {
          if (node.tagName === 'VIDEO' || node.tagName === 'AUDIO') {
            const src = node.src || node.currentSrc;
            if (src && isMediaUrl(src)) {
              notifyMediaFound(src);
            }
          }

          if (node.querySelectorAll) {
            node.querySelectorAll('video, audio').forEach(media => {
              const src = media.src || media.currentSrc;
              if (src && isMediaUrl(src)) {
                notifyMediaFound(src);
              }
            });
          }
        }
      }
    }
  });

  if (document.body) {
    domObserver.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  // Initial scan
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scanExistingMedia);
  } else {
    scanExistingMedia();
  }

  // Periodic scan
  setInterval(scanExistingMedia, 3000);

  console.log('grabTheSauce: Injected script ready');
})();
