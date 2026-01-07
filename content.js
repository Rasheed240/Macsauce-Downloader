// content.js - Enhanced media detector for grabTheSauce

class MediaDetector {
  constructor() {
    this.detectedMedia = new Map();
    this.processedUrls = new Set();
    this.observer = null;
    this.init();
  }

  init() {
    console.log('grabTheSauce: Content script initializing...');

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.scanPage());
    } else {
      this.scanPage();
    }

    this.setupObserver();
    this.injectPageScript();

    // Listen for network-detected media from background
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.type === 'MEDIA_DETECTED') {
        console.log('grabTheSauce: Media from background:', request.url.substring(0, 100));
        this.addMediaFromNetwork(request.url);
      }
    });

    // Listen for messages from injected script
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;

      if (event.data.type === 'MEDIA_PLAYERS_DETECTED') {
        console.log('grabTheSauce: Players detected:', event.data.players.length);
        event.data.players.forEach(player => {
          this.addMediaFromPlayer(player);
        });
      }

      if (event.data.type === 'MEDIA_XHR_DETECTED' ||
          event.data.type === 'MEDIA_FETCH_DETECTED' ||
          event.data.type === 'MEDIA_SRC_SET') {
        console.log('grabTheSauce: Media from injected script:', event.data.url.substring(0, 100));
        this.addMediaFromNetwork(event.data.url, event.data.metadata);
      }
    });

    console.log('grabTheSauce: Content script initialized');
  }

  scanPage() {
    // Scan for HTML5 video and audio elements
    this.scanMediaElements();

    // Scan for source elements
    this.scanSourceElements();

    // Scan for iframes (embedded content)
    this.scanIframes();

    // Check for video/audio players
    setTimeout(() => this.detectMediaPlayers(), 1000);

    // Send detected media to storage
    this.sendDetectedMedia();
  }

  getMediaMetadata() {
    const hostname = window.location.hostname;
    let metadata = {
      title: document.title,
      thumbnail: null,
      duration: null,
      source: hostname
    };

    // Try to get title from common selectors
    const titleSelectors = [
      'h1',
      'meta[property="og:title"]',
      'meta[name="twitter:title"]',
      '[class*="title"]',
      '[class*="Title"]'
    ];

    for (const selector of titleSelectors) {
      const element = document.querySelector(selector);
      if (element) {
        const title = element.content || element.textContent;
        if (title && title.trim() && title.trim().length > 3) {
          metadata.title = title.trim();
          break;
        }
      }
    }

    // Try to get thumbnail from meta tags
    const ogImage = document.querySelector('meta[property="og:image"]');
    if (ogImage) metadata.thumbnail = ogImage.content;

    const twitterImage = document.querySelector('meta[name="twitter:image"]');
    if (twitterImage && !metadata.thumbnail) metadata.thumbnail = twitterImage.content;

    // Try to get video poster
    const video = document.querySelector('video[poster]');
    if (video && video.poster && !metadata.thumbnail) {
      metadata.thumbnail = video.poster;
    }

    // Try to get duration from video element
    const videoElement = document.querySelector('video');
    if (videoElement && videoElement.duration && isFinite(videoElement.duration)) {
      metadata.duration = this.formatDuration(videoElement.duration);
    }

    // Clean up title (remove common suffixes)
    if (metadata.title) {
      metadata.title = metadata.title
        .replace(/ - [A-Za-z]+\.com$/i, '')
        .replace(/ \| [A-Za-z]+\.com$/i, '')
        .replace(/ on [A-Za-z]+$/i, '')
        .replace(/\s+/g, ' ')
        .trim()
        .substring(0, 150);
    }

    return metadata;
  }

  isValidMediaUrl(url) {
    if (!url || typeof url !== 'string') return false;

    // Skip thumbnails, images, and tiny files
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
      /\.(mp4|webm|ogg|avi|mkv|mov|flv|wmv|m3u8|mpd|m4v|3gp)(\?|$|&)/i,
      // Audio formats
      /\.(mp3|wav|aac|flac|m4a|opus|weba)(\?|$|&)/i,
      // Streaming patterns
      /\/videoplayback\?/i,
      /\/video\//i,
      /\/stream/i,
      /\/media\//i,
      /mime=(video|audio)/i,
      // Generic CDN patterns
      /googlevideo\.com/i,
      /-cdn.*\.(mp4|m3u8)/i,
      /cdn.*video/i
    ];

    return mediaPatterns.some(pattern => pattern.test(url));
  }

  categorizeMedia(url, element = null) {
    const urlLower = url.toLowerCase();
    let mediaType = 'video'; // default
    let quality = 'Original';
    let format = 'mp4';
    let hasAudio = true;

    // Determine format
    if (urlLower.includes('.m3u8')) format = 'hls';
    else if (urlLower.includes('.mpd')) format = 'dash';
    else if (urlLower.includes('.webm')) format = 'webm';
    else if (urlLower.includes('.mp3')) format = 'mp3';
    else if (urlLower.includes('.aac')) format = 'aac';
    else if (urlLower.includes('.wav')) format = 'wav';
    else if (urlLower.includes('.m4a')) format = 'm4a';
    else if (urlLower.includes('.opus')) format = 'opus';

    // Determine media type
    const audioExtensions = /\.(mp3|wav|aac|flac|m4a|opus|weba)(\?|$|&)/i;
    const audioMime = /mime=audio/i;

    if (audioExtensions.test(url) || audioMime.test(url)) {
      mediaType = 'audio';
      format = url.match(/\.(mp3|wav|aac|flac|m4a|opus)/i)?.[1] || 'mp3';
    } else if (/mime=video/i.test(url)) {
      mediaType = 'video';
    }

    // For YouTube
    if (url.includes('youtube.com') || url.includes('googlevideo.com')) {
      const hasVideoMime = /mime=video/i.test(url);
      const hasAudioMime = /mime=audio/i.test(url);

      if (hasAudioMime && !hasVideoMime) {
        mediaType = 'audio';
        format = 'mp3';
      } else if (hasVideoMime) {
        mediaType = 'video';
      }

      // Extract quality from YouTube URL
      const qualityMatch = url.match(/quality=(\w+)/);
      if (qualityMatch) {
        quality = qualityMatch[1];
      } else {
        const itag = url.match(/itag=(\d+)/);
        if (itag) {
          const itagNum = parseInt(itag[1]);
          // YouTube itag to quality mapping
          if (itagNum >= 401) quality = '2160p60 (4K)';
          else if (itagNum >= 337) quality = '2160p (4K)';
          else if (itagNum >= 315) quality = '2160p60 (4K)';
          else if (itagNum >= 308) quality = '1440p60';
          else if (itagNum >= 271) quality = '1440p';
          else if (itagNum >= 303) quality = '1080p60';
          else if (itagNum >= 299) quality = '1080p60';
          else if (itagNum >= 248) quality = '1080p';
          else if (itagNum >= 247) quality = '720p';
          else if (itagNum >= 244) quality = '480p';
          else if (itagNum >= 243) quality = '360p';
          else if (itagNum >= 242) quality = '240p';
          else if (itagNum >= 140) quality = '128kbps';
        }
      }
    }

    // Check element properties if available
    if (element) {
      if (element.tagName === 'AUDIO') {
        mediaType = 'audio';
      } else if (element.tagName === 'VIDEO') {
        if (element.videoHeight) {
          if (element.videoHeight >= 2160) quality = '2160p (4K)';
          else if (element.videoHeight >= 1440) quality = '1440p';
          else if (element.videoHeight >= 1080) quality = '1080p';
          else if (element.videoHeight >= 720) quality = '720p';
          else if (element.videoHeight >= 480) quality = '480p';
          else if (element.videoHeight >= 360) quality = '360p';
        }
      }
    }

    return { mediaType, quality, format, hasAudio };
  }

  addMediaFromNetwork(url, externalMetadata = {}) {
    if (!this.isValidMediaUrl(url)) return;
    if (this.processedUrls.has(url)) return;

    this.processedUrls.add(url);

    const pageMetadata = this.getMediaMetadata();
    const categorization = this.categorizeMedia(url);
    const metadata = { ...pageMetadata, ...externalMetadata };

    const mediaInfo = {
      id: `network_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      url: url,
      title: metadata.title || 'Untitled Media',
      duration: metadata.duration || 'Unknown',
      thumbnail: metadata.thumbnail || this.generatePlaceholderThumbnail(categorization.mediaType),
      quality: categorization.quality,
      qualities: [categorization.quality],
      hasAudio: categorization.hasAudio,
      format: categorization.format,
      mediaType: categorization.mediaType,
      size: 'Unknown',
      source: metadata.source || 'Network Request',
      timestamp: Date.now()
    };

    // Check for duplicates (same title and type)
    const existing = Array.from(this.detectedMedia.values()).find(m =>
      m.title === mediaInfo.title &&
      m.mediaType === mediaInfo.mediaType &&
      Math.abs(m.timestamp - mediaInfo.timestamp) < 5000 // within 5 seconds
    );

    if (existing) {
      // Merge qualities
      if (!existing.qualities.includes(categorization.quality)) {
        existing.qualities.push(categorization.quality);
        existing.qualities = this.sortQualities(existing.qualities);
      }
    } else {
      this.detectedMedia.set(mediaInfo.id, mediaInfo);
    }

    this.sendDetectedMedia();
  }

  sortQualities(qualities) {
    const order = [
      '2160p60 (4K)', '2160p (4K)', '1440p60', '1440p',
      '1080p60', '1080p', '720p60', '720p', '480p', '360p', '240p',
      '320kbps', '256kbps', '192kbps', '128kbps', '96kbps',
      'Original', 'Unknown'
    ];
    return [...new Set(qualities)].sort((a, b) => {
      const aIndex = order.indexOf(a);
      const bIndex = order.indexOf(b);
      const aVal = aIndex === -1 ? 999 : aIndex;
      const bVal = bIndex === -1 ? 999 : bIndex;
      return aVal - bVal;
    });
  }

  generatePlaceholderThumbnail(mediaType) {
    const color = mediaType === 'audio' ? '%23f093fb' : '%23667eea';
    const icon = mediaType === 'audio'
      ? '<path fill="%23fff" d="M9 4l6-2v12l-6 2V4z M3 10h4v6H3v-6z"/>'
      : '<path fill="%23fff" d="M5 4h8l6 4-6 4H5V4z"/>';

    return `data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="160" height="90" fill="${color}"%3E%3Crect width="160" height="90"/%3E${icon}%3C/svg%3E`;
  }

  scanMediaElements() {
    // Scan video elements
    const videos = document.querySelectorAll('video');
    videos.forEach((video) => {
      const url = video.src || video.currentSrc;
      if (url && this.isValidMediaUrl(url) && !this.processedUrls.has(url)) {
        this.processedUrls.add(url);
        const metadata = this.getMediaMetadata();
        const categorization = this.categorizeMedia(url, video);

        const mediaInfo = {
          id: `video_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          url: url,
          title: metadata.title || 'Untitled Video',
          duration: this.formatDuration(video.duration) || metadata.duration || 'Unknown',
          thumbnail: this.captureThumbnail(video) || video.poster || metadata.thumbnail || this.generatePlaceholderThumbnail('video'),
          quality: categorization.quality,
          qualities: [categorization.quality],
          hasAudio: !video.muted,
          format: categorization.format,
          mediaType: 'video',
          size: 'Unknown',
          source: metadata.source || 'HTML5 Video',
          timestamp: Date.now()
        };

        this.detectedMedia.set(mediaInfo.id, mediaInfo);
      }
    });

    // Scan audio elements
    const audios = document.querySelectorAll('audio');
    audios.forEach((audio) => {
      const url = audio.src || audio.currentSrc;
      if (url && this.isValidMediaUrl(url) && !this.processedUrls.has(url)) {
        this.processedUrls.add(url);
        const metadata = this.getMediaMetadata();
        const categorization = this.categorizeMedia(url, audio);

        const mediaInfo = {
          id: `audio_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          url: url,
          title: metadata.title || 'Untitled Audio',
          duration: this.formatDuration(audio.duration) || metadata.duration || 'Unknown',
          thumbnail: metadata.thumbnail || this.generatePlaceholderThumbnail('audio'),
          quality: categorization.quality,
          qualities: [categorization.quality],
          hasAudio: true,
          format: categorization.format,
          mediaType: 'audio',
          size: 'Unknown',
          source: metadata.source || 'HTML5 Audio',
          timestamp: Date.now()
        };

        this.detectedMedia.set(mediaInfo.id, mediaInfo);
      }
    });
  }

  scanSourceElements() {
    const sources = document.querySelectorAll('source[src]');

    sources.forEach((source) => {
      const url = source.src;
      const type = source.type || '';

      if (this.isValidMediaUrl(url) && !this.processedUrls.has(url)) {
        this.processedUrls.add(url);
        const parent = source.closest('video, audio');
        const metadata = this.getMediaMetadata();
        const categorization = this.categorizeMedia(url, parent);

        const mediaInfo = {
          id: `source_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          url: url,
          title: metadata.title || 'Untitled Media',
          duration: parent ? this.formatDuration(parent.duration) : 'Unknown',
          thumbnail: parent?.poster || metadata.thumbnail || this.generatePlaceholderThumbnail(categorization.mediaType),
          quality: source.getAttribute('label') || source.getAttribute('data-quality') || categorization.quality,
          qualities: [source.getAttribute('label') || categorization.quality],
          hasAudio: true,
          format: categorization.format,
          mediaType: categorization.mediaType,
          size: source.getAttribute('size') || 'Unknown',
          source: metadata.source || 'Source Element',
          timestamp: Date.now()
        };

        this.detectedMedia.set(mediaInfo.id, mediaInfo);
      }
    });
  }

  scanIframes() {
    const iframes = document.querySelectorAll('iframe[src]');

    iframes.forEach((iframe) => {
      const src = iframe.src;

      if (this.isVideoIframe(src) && !this.processedUrls.has(src)) {
        this.processedUrls.add(src);
        const metadata = this.getMediaMetadata();

        const mediaInfo = {
          id: `iframe_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          url: src,
          title: metadata.title || 'Embedded Video',
          duration: metadata.duration || 'Unknown',
          thumbnail: metadata.thumbnail || this.generatePlaceholderThumbnail('video'),
          quality: 'Original',
          qualities: ['Original'],
          hasAudio: true,
          format: 'iframe',
          mediaType: 'video',
          size: 'Unknown',
          source: this.detectPlatform(src),
          platform: this.detectPlatform(src),
          timestamp: Date.now()
        };

        this.detectedMedia.set(mediaInfo.id, mediaInfo);
      }
    });
  }

  addMediaFromPlayer(player) {
    if (!this.isValidMediaUrl(player.src)) return;
    if (this.processedUrls.has(player.src)) return;

    this.processedUrls.add(player.src);
    const metadata = this.getMediaMetadata();
    const categorization = this.categorizeMedia(player.src);

    const mediaInfo = {
      id: `player_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      url: player.src,
      title: player.title || metadata.title || 'Untitled Media',
      duration: player.duration ? this.formatDuration(player.duration) : metadata.duration || 'Unknown',
      thumbnail: player.thumbnail || metadata.thumbnail || this.generatePlaceholderThumbnail(categorization.mediaType),
      quality: player.label || categorization.quality,
      qualities: [player.label || categorization.quality],
      hasAudio: true,
      format: categorization.format,
      mediaType: categorization.mediaType,
      size: 'Unknown',
      source: player.type || metadata.source,
      timestamp: Date.now()
    };

    this.detectedMedia.set(mediaInfo.id, mediaInfo);
    this.sendDetectedMedia();
  }

  detectMediaPlayers() {
    window.postMessage({ type: 'CHECK_PLAYERS' }, '*');
  }

  setupObserver() {
    if (!document.body) {
      setTimeout(() => this.setupObserver(), 100);
      return;
    }

    this.observer = new MutationObserver((mutations) => {
      let shouldRescan = false;

      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === 1) {
            if (node.tagName === 'VIDEO' ||
                node.tagName === 'AUDIO' ||
                node.tagName === 'IFRAME' ||
                node.querySelector('video, audio, iframe')) {
              shouldRescan = true;
            }
          }
        });
      });

      if (shouldRescan) {
        setTimeout(() => this.scanPage(), 500);
      }
    });

    this.observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  injectPageScript() {
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('injected.js');
    script.onload = function() {
      this.remove();
    };
    (document.head || document.documentElement).appendChild(script);
  }

  formatDuration(seconds) {
    if (!seconds || isNaN(seconds) || !isFinite(seconds)) return null;

    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    if (hours > 0) {
      return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  captureThumbnail(element) {
    try {
      if (element.videoWidth === 0 || element.videoHeight === 0) return null;

      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(element, 0, 0, 160, 90);
      return canvas.toDataURL('image/jpeg', 0.6);
    } catch {
      return null;
    }
  }

  isVideoIframe(src) {
    if (!src) return false;
    // Check if iframe src contains common video-related patterns
    return /video|player|embed|watch/i.test(src);
  }

  detectPlatform(url) {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname.replace('www.', '');
    } catch {
      return 'Unknown';
    }
  }

  sendDetectedMedia() {
    const mediaArray = Array.from(this.detectedMedia.values());

    console.log(`grabTheSauce: Sending ${mediaArray.length} media items to storage`);
    console.log('Media items:', mediaArray.map(m => ({
      title: m.title,
      type: m.mediaType,
      url: m.url.substring(0, 80)
    })));

    chrome.runtime.sendMessage({
      type: 'DETECTED_MEDIA',
      media: mediaArray
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Error sending media:', chrome.runtime.lastError);
      } else {
        console.log('Media sent successfully');
      }
    });
  }
}

// Initialize detector
const detector = new MediaDetector();

console.log('grabTheSauce: Content script loaded');
