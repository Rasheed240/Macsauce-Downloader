// background.js - Service Worker for grabTheSauce

class DownloadManager {
  constructor() {
    this.activeDownloads = new Map();
    this.downloadQueue = [];
    this.maxConcurrent = 3;
  }

  async startDownload(mediaInfo) {
    const downloadId = Date.now().toString();

    try {
      // For direct media files
      if (mediaInfo.url.match(/\.(mp4|webm|avi|mkv|mov|mp3|wav|aac|flac|m4a)(\?|$|&)/i)) {
        return await this.downloadDirect(mediaInfo, downloadId);
      }

      // For HLS streams (m3u8)
      if (mediaInfo.url.includes('.m3u8') || mediaInfo.format === 'hls') {
        return await this.downloadHLS(mediaInfo, downloadId);
      }

      // For DASH streams
      if (mediaInfo.url.includes('.mpd') || mediaInfo.format === 'dash') {
        return await this.downloadDASH(mediaInfo, downloadId);
      }

      // Fallback to direct download
      return await this.downloadDirect(mediaInfo, downloadId);

    } catch (error) {
      console.error('Download error:', error);
      this.notifyError(downloadId, error.message);
    }
  }

  async downloadDirect(mediaInfo, downloadId) {
    const filename = this.generateFilename(mediaInfo);

    console.log('grabTheSauce: Starting download');
    console.log('URL:', mediaInfo.url.substring(0, 100));
    console.log('Filename:', filename);

    const downloadOptions = {
      url: mediaInfo.url,
      filename: filename,
      saveAs: false,
      conflictAction: 'uniquify'
    };

    chrome.downloads.download(downloadOptions, (id) => {
      if (chrome.runtime.lastError) {
        console.error('Download failed:', chrome.runtime.lastError);
        this.notifyError(downloadId, chrome.runtime.lastError.message);
        return;
      }

      console.log('Download started with ID:', id);

      this.activeDownloads.set(id, {
        id: downloadId,
        chromeId: id,
        mediaInfo: mediaInfo,
        startTime: Date.now()
      });

      this.trackProgress(id);
    });
  }

  async downloadHLS(mediaInfo, downloadId) {
    // For HLS streams, we'd need to fetch the m3u8 playlist and download segments
    // For now, fallback to direct download (many browsers can handle m3u8)
    console.log('HLS stream detected, attempting direct download');
    return this.downloadDirect(mediaInfo, downloadId);
  }

  async downloadDASH(mediaInfo, downloadId) {
    // Similar to HLS but for DASH streams
    console.log('DASH stream detected, attempting direct download');
    return this.downloadDirect(mediaInfo, downloadId);
  }

  trackProgress(chromeDownloadId) {
    const interval = setInterval(() => {
      chrome.downloads.search({ id: chromeDownloadId }, (results) => {
        if (results.length === 0) {
          clearInterval(interval);
          return;
        }

        const download = results[0];
        const info = this.activeDownloads.get(chromeDownloadId);

        if (!info) {
          clearInterval(interval);
          return;
        }

        const progress = download.totalBytes > 0
          ? (download.bytesReceived / download.totalBytes) * 100
          : 0;

        const speed = this.calculateSpeed(
          download.bytesReceived,
          info.startTime
        );

        // Send progress to popup
        chrome.runtime.sendMessage({
          type: 'DOWNLOAD_PROGRESS',
          data: {
            id: info.id,
            progress: Math.round(progress),
            speed: speed,
            status: download.state
          }
        }).catch(() => {
          // Popup might be closed, ignore error
        });

        if (download.state === 'complete' || download.state === 'interrupted') {
          clearInterval(interval);
          this.activeDownloads.delete(chromeDownloadId);

          if (download.state === 'complete') {
            this.notifyComplete(info.id, info.mediaInfo.title);
          } else {
            this.notifyError(info.id, 'Download was interrupted');
          }
        }
      });
    }, 500);
  }

  calculateSpeed(bytesReceived, startTime) {
    const elapsed = (Date.now() - startTime) / 1000; // seconds
    const mbReceived = bytesReceived / (1024 * 1024);
    const speed = elapsed > 0 ? mbReceived / elapsed : 0;
    return `${speed.toFixed(1)} MB/s`;
  }

  generateFilename(mediaInfo) {
    const sanitize = (str) => {
      return str
        .replace(/[<>:"/\\|?*]/g, '') // Remove invalid characters
        .replace(/\s+/g, '_') // Replace spaces with underscores
        .replace(/_{2,}/g, '_') // Replace multiple underscores with single
        .substring(0, 150) // Limit length
        .trim();
    };

    let title = mediaInfo.title || 'media';

    // Remove common suffixes
    title = title
      .replace(/ - [A-Za-z]+\.com$/i, '')
      .replace(/ \| [A-Za-z]+\.com$/i, '')
      .replace(/ on [A-Za-z]+$/i, '');

    title = sanitize(title);
    const quality = mediaInfo.quality && mediaInfo.quality !== 'Original' && mediaInfo.quality !== 'Unknown'
      ? `_${sanitize(mediaInfo.quality)}`
      : '';

    // Determine extension
    let extension;
    if (mediaInfo.audioOnly) {
      extension = '.mp3';
    } else if (mediaInfo.mediaType === 'audio') {
      extension = mediaInfo.format && mediaInfo.format !== 'mp4' ? `.${mediaInfo.format}` : '.mp3';
    } else {
      extension = mediaInfo.format && ['webm', 'avi', 'mkv', 'mov'].includes(mediaInfo.format)
        ? `.${mediaInfo.format}`
        : '.mp4';
    }

    return `${title}${quality}${extension}`;
  }

  notifyComplete(downloadId, title) {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: 'Download Complete',
      message: `${title || 'Your media'} has been downloaded successfully!`
    });
  }

  notifyError(downloadId, message) {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: 'Download Failed',
      message: message || 'An error occurred during download'
    });
  }
}

// Initialize download manager
const downloadManager = new DownloadManager();

// Listen for messages from content script and popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('grabTheSauce Background: Received message:', request.type);

  switch (request.type) {
    case 'DETECTED_MEDIA':
      // Store detected media for popup to retrieve
      console.log(`Storing ${request.media.length} media items`);
      chrome.storage.local.set({
        detectedMedia: request.media,
        tabId: sender.tab?.id
      }, () => {
        console.log('Media stored successfully');
      });
      sendResponse({ success: true });
      break;

    case 'START_DOWNLOAD':
      console.log('Starting download for:', request.media.title);
      downloadManager.startDownload(request.media);
      sendResponse({ success: true });
      break;

    case 'PAUSE_DOWNLOAD':
      if (request.chromeId) {
        chrome.downloads.pause(request.chromeId);
      }
      sendResponse({ success: true });
      break;

    case 'RESUME_DOWNLOAD':
      if (request.chromeId) {
        chrome.downloads.resume(request.chromeId);
      }
      sendResponse({ success: true });
      break;

    case 'CANCEL_DOWNLOAD':
      if (request.chromeId) {
        chrome.downloads.cancel(request.chromeId, () => {
          chrome.downloads.erase({ id: request.chromeId });
        });
      }
      sendResponse({ success: true });
      break;

    case 'GET_SETTINGS':
      chrome.storage.local.get(['settings'], (result) => {
        sendResponse(result.settings || {
          maxConcurrent: 3,
          defaultQuality: 'highest',
          autoDetect: true,
          downloadPath: 'downloads/'
        });
      });
      return true; // Keep channel open for async response

    case 'SAVE_SETTINGS':
      chrome.storage.local.set({ settings: request.settings });
      downloadManager.maxConcurrent = request.settings.maxConcurrent;
      sendResponse({ success: true });
      break;
  }

  return true;
});

// Monitor web requests for media content
chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    const url = details.url;

    // Detect media URLs
    const isMedia = (
      /\.(mp4|webm|ogg|avi|mkv|mov|flv|wmv|m3u8|mpd|m4v|3gp)(\?|$|&)/i.test(url) ||
      /\.(mp3|wav|aac|flac|m4a|opus|weba)(\?|$|&)/i.test(url) ||
      /\/videoplayback\?/i.test(url) ||
      /\/video\//i.test(url) ||
      /\/media\//i.test(url) ||
      /mime=(video|audio)/i.test(url) ||
      /googlevideo\.com/i.test(url) ||
      /-cdn.*\.(mp4|m3u8)/i.test(url)
    );

    if (isMedia) {
      // Send to content script
      chrome.tabs.sendMessage(details.tabId, {
        type: 'MEDIA_DETECTED',
        url: details.url,
        method: details.method
      }).catch(() => {
        // Content script might not be ready, ignore error
      });
    }
  },
  { urls: ["<all_urls>"] }
);

// Clear old media data when tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.local.get(['tabId'], (result) => {
    if (result.tabId === tabId) {
      // Clear media data when the tab that had media is closed
      chrome.storage.local.set({ detectedMedia: [] });
    }
  });
});

// Clear media data when navigating to a new page
chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId === 0) {
    // Main frame navigation
    chrome.storage.local.get(['tabId'], (result) => {
      if (result.tabId === details.tabId) {
        // Clear media data when navigating away
        chrome.storage.local.set({ detectedMedia: [] });
      }
    });
  }
});

console.log('grabTheSauce: Background script loaded');
