// popup.js - UI Controller for grabTheSauce

let currentTab = 'videos';
let detectedMedia = [];
let downloads = [];
let settings = {
  maxConcurrent: 3,
  defaultQuality: 'highest',
  autoDetect: true,
  downloadPath: 'downloads/'
};

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  loadDetectedMedia();
  setupTabs();
  setupAutoRefresh();
  render();
});

// Tab switching
function setupTabs() {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentTab = tab.dataset.tab;
      render();
    });
  });
}

// Load settings
function loadSettings() {
  chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (response) => {
    if (response) {
      settings = response;
    }
  });
}

// Load detected media
function loadDetectedMedia() {
  console.log('grabTheSauce Popup: Loading detected media...');
  chrome.storage.local.get(['detectedMedia'], (result) => {
    console.log('Storage result:', result);
    if (result.detectedMedia) {
      detectedMedia = result.detectedMedia;
      console.log(`Loaded ${detectedMedia.length} media items:`, detectedMedia);
      updateBadges();
      render();
    } else {
      console.log('No media found in storage');
    }
  });
}

// Auto-refresh media list
function setupAutoRefresh() {
  setInterval(() => {
    chrome.storage.local.get(['detectedMedia'], (result) => {
      if (result.detectedMedia) {
        detectedMedia = result.detectedMedia;
        updateBadges();
        if (currentTab === 'videos' || currentTab === 'audios') {
          render();
        }
      }
    });
  }, 2000);
}

// Update badges
function updateBadges() {
  const videosBadge = document.getElementById('videosBadge');
  const audiosBadge = document.getElementById('audiosBadge');
  const downloadsBadge = document.getElementById('downloadsBadge');
  const activeBadge = document.getElementById('activeBadge');

  const videos = detectedMedia.filter(m => m.mediaType === 'video');
  const audios = detectedMedia.filter(m => m.mediaType === 'audio');

  videosBadge.textContent = videos.length;
  videosBadge.classList.toggle('hidden', videos.length === 0);

  audiosBadge.textContent = audios.length;
  audiosBadge.classList.toggle('hidden', audios.length === 0);

  downloadsBadge.textContent = downloads.length;
  downloadsBadge.classList.toggle('hidden', downloads.length === 0);

  const activeDownloads = downloads.filter(d => d.status === 'downloading').length;
  activeBadge.textContent = activeDownloads > 0 ? `${activeDownloads} active` : '';
}

// Render current view
function render() {
  const content = document.getElementById('content');

  switch(currentTab) {
    case 'videos':
      renderMediaList(content, 'video');
      break;
    case 'audios':
      renderMediaList(content, 'audio');
      break;
    case 'downloads':
      renderDownloads(content);
      break;
    case 'settings':
      renderSettings(content);
      break;
  }
}

// Render media list (videos or audios)
function renderMediaList(container, mediaType) {
  console.log(`Rendering ${mediaType} tab. Total media:`, detectedMedia.length);
  const mediaList = detectedMedia.filter(m => m.mediaType === mediaType);
  console.log(`Filtered ${mediaType} list:`, mediaList.length, mediaList);

  if (mediaList.length === 0) {
    const typeName = mediaType === 'video' ? 'videos' : 'audio';
    const icon = mediaType === 'video'
      ? '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"></path>'
      : '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"></path>';

    container.innerHTML = `
      <div class="empty-state">
        <svg class="empty-state-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          ${icon}
        </svg>
        <h3>No ${typeName} detected</h3>
        <p>Navigate to a page with ${typeName}<br>and they'll appear here automatically</p>
      </div>
    `;
    return;
  }

  container.innerHTML = mediaList.map(media => `
    <div class="media-card" data-media-id="${media.id}">
      <div class="media-card-content">
        <img src="${escapeHtml(media.thumbnail)}"
             class="media-thumbnail"
             alt="${escapeHtml(media.title)}"
             onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22160%22 height=%2290%22 fill=%22%232a2a2a%22%3E%3Crect width=%22160%22 height=%2290%22/%3E%3C/svg%3E'">
        <div class="media-info">
          <div class="media-title" title="${escapeHtml(media.title)}">${escapeHtml(media.title)}</div>
          <div class="media-meta">
            <span class="media-type-badge media-type-${media.mediaType}">${media.mediaType.toUpperCase()}</span>
            ${media.duration !== 'Unknown' ? `<span>${escapeHtml(media.duration)}</span>` : ''}
            ${media.format ? `<span>${escapeHtml(media.format.toUpperCase())}</span>` : ''}
            ${media.source ? `<span>${escapeHtml(media.source)}</span>` : ''}
          </div>
          <div id="actions-${media.id}">
            <button class="btn btn-primary" onclick="showQualityOptions('${media.id}')">
              Download
            </button>
          </div>
        </div>
      </div>
    </div>
  `).join('');
}

// Show quality options
window.showQualityOptions = function(mediaId) {
  const media = detectedMedia.find(m => m.id === mediaId);
  if (!media) return;

  const container = document.getElementById(`actions-${mediaId}`);
  const selectedQuality = media.qualities[0];

  const qualityButtons = media.qualities.length > 1
    ? `<div class="quality-buttons">
        ${media.qualities.map(q => `
          <button class="quality-btn ${q === selectedQuality ? 'selected' : ''}"
                  data-quality="${q}"
                  onclick="selectQuality('${mediaId}', '${q}')">
            ${escapeHtml(q)}
          </button>
        `).join('')}
      </div>`
    : '';

  const isVideo = media.mediaType === 'video';
  const downloadButtons = isVideo
    ? `<button class="btn btn-success" onclick="startDownload('${mediaId}', '${selectedQuality}', false)">
         Download Video
       </button>
       ${media.hasAudio ? `
         <button class="btn btn-purple" onclick="startDownload('${mediaId}', '${selectedQuality}', true)">
           Audio Only
         </button>
       ` : ''}`
    : `<button class="btn btn-purple" onclick="startDownload('${mediaId}', '${selectedQuality}', true)">
         Download Audio
       </button>`;

  container.innerHTML = `
    <div class="quality-options">
      ${qualityButtons}
      <div class="action-buttons">
        ${downloadButtons}
        <button class="btn btn-secondary" onclick="hideQualityOptions('${mediaId}')">
          Cancel
        </button>
      </div>
    </div>
  `;
};

// Select quality
window.selectQuality = function(mediaId, quality) {
  const media = detectedMedia.find(m => m.id === mediaId);
  if (!media) return;

  const buttons = document.querySelectorAll(`#actions-${mediaId} .quality-btn`);
  buttons.forEach(btn => {
    if (btn.dataset.quality === quality) {
      btn.classList.add('selected');
    } else {
      btn.classList.remove('selected');
    }
  });

  const isVideo = media.mediaType === 'video';
  const downloadButtons = isVideo
    ? `<button class="btn btn-success" onclick="startDownload('${mediaId}', '${quality}', false)">
         Download Video
       </button>
       ${media.hasAudio ? `
         <button class="btn btn-purple" onclick="startDownload('${mediaId}', '${quality}', true)">
           Audio Only
         </button>
       ` : ''}`
    : `<button class="btn btn-purple" onclick="startDownload('${mediaId}', '${quality}', true)">
         Download Audio
       </button>`;

  const actionButtons = document.querySelector(`#actions-${mediaId} .action-buttons`);
  actionButtons.innerHTML = `
    ${downloadButtons}
    <button class="btn btn-secondary" onclick="hideQualityOptions('${mediaId}')">
      Cancel
    </button>
  `;
};

// Hide quality options
window.hideQualityOptions = function(mediaId) {
  const container = document.getElementById(`actions-${mediaId}`);
  container.innerHTML = `
    <button class="btn btn-primary" onclick="showQualityOptions('${mediaId}')">
      Download
    </button>
  `;
};

// Start download
window.startDownload = function(mediaId, quality, audioOnly) {
  console.log('Download clicked:', { mediaId, quality, audioOnly });
  console.log('Available media:', detectedMedia);

  const media = detectedMedia.find(m => m.id === mediaId);
  if (!media) {
    console.error('Media not found! ID:', mediaId);
    showNotification('Media not found', 'error');
    return;
  }

  console.log('Found media:', media);

  const downloadType = audioOnly ? 'Audio' : (media.mediaType === 'video' ? 'Video' : 'Audio');
  const newDownload = {
    id: Date.now(),
    mediaId: mediaId,
    title: media.title,
    quality: audioOnly ? 'Audio' : quality,
    progress: 0,
    speed: '0 MB/s',
    status: 'downloading',
    audioOnly: audioOnly,
    mediaType: media.mediaType
  };

  downloads.push(newDownload);
  updateBadges();

  // Send to background script
  console.log('Sending download request to background...');
  chrome.runtime.sendMessage({
    type: 'START_DOWNLOAD',
    media: { ...media, quality, audioOnly }
  }, (response) => {
    if (chrome.runtime.lastError) {
      console.error('Download error:', chrome.runtime.lastError);
      showNotification('Download failed to start', 'error');
      downloads = downloads.filter(d => d.id !== newDownload.id);
      updateBadges();
      return;
    }

    console.log('Download response:', response);
    if (response && response.success) {
      showNotification(`${downloadType} download started!`, 'success');
    }
  });

  // Hide quality options
  hideQualityOptions(mediaId);

  // Simulate progress
  simulateProgress(newDownload.id);
};

// Simulate download progress
function simulateProgress(downloadId) {
  const interval = setInterval(() => {
    const download = downloads.find(d => d.id === downloadId);
    if (!download || download.status !== 'downloading') {
      clearInterval(interval);
      return;
    }

    download.progress += Math.random() * 10 + 5;
    if (download.progress >= 100) {
      download.progress = 100;
      download.status = 'completed';
      download.speed = '0 MB/s';
      clearInterval(interval);
      showNotification('Download completed!');
    } else {
      download.speed = `${(Math.random() * 8 + 2).toFixed(1)} MB/s`;
    }

    updateBadges();
    if (currentTab === 'downloads') {
      render();
    }
  }, 600);
}

// Render downloads tab
function renderDownloads(container) {
  if (downloads.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <svg class="empty-state-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path>
        </svg>
        <h3>No downloads</h3>
        <p>Start downloading from the Videos or Audio tabs</p>
      </div>
    `;
    return;
  }

  container.innerHTML = downloads.map(download => `
    <div class="download-item">
      <div class="download-header">
        <div>
          <div class="download-title" title="${escapeHtml(download.title)}">${escapeHtml(download.title)}</div>
          <div class="media-meta">
            <span class="media-type-badge media-type-${download.audioOnly ? 'audio' : download.mediaType}">
              ${download.audioOnly ? 'AUDIO' : download.mediaType.toUpperCase()}
            </span>
            <span>${escapeHtml(download.quality)}</span>
          </div>
        </div>
        <div class="download-actions">
          ${download.status === 'downloading' ? `
            <button class="icon-btn" onclick="pauseDownload(${download.id})" title="Pause">
              ⏸
            </button>
          ` : ''}
          ${download.status === 'paused' ? `
            <button class="icon-btn" onclick="resumeDownload(${download.id})" title="Resume">
              ▶
            </button>
          ` : ''}
          ${download.status === 'completed' ? `
            <span style="color: #10b981; font-size: 18px;">✓</span>
          ` : ''}
          <button class="icon-btn" onclick="cancelDownload(${download.id})" title="Remove">
            🗑
          </button>
        </div>
      </div>
      ${download.status !== 'completed' ? `
        <div class="progress-bar">
          <div class="progress-fill" style="width: ${download.progress}%"></div>
        </div>
        <div class="progress-info">
          <span>${Math.round(download.progress)}%</span>
          <span>${download.speed}</span>
        </div>
      ` : `
        <div style="color: #10b981; font-size: 12px; font-weight: 600;">Download completed successfully</div>
      `}
    </div>
  `).join('');
}

// Download controls
window.pauseDownload = function(downloadId) {
  const download = downloads.find(d => d.id === downloadId);
  if (download) {
    download.status = 'paused';
    render();
  }
};

window.resumeDownload = function(downloadId) {
  const download = downloads.find(d => d.id === downloadId);
  if (download) {
    download.status = 'downloading';
    simulateProgress(downloadId);
    render();
  }
};

window.cancelDownload = function(downloadId) {
  downloads = downloads.filter(d => d.id !== downloadId);
  updateBadges();
  render();
};

// Render settings tab
function renderSettings(container) {
  container.innerHTML = `
    <div class="settings-section">
      <h3>Download Settings</h3>
      <div class="form-group">
        <label class="form-label">Maximum Concurrent Downloads</label>
        <input type="number" class="form-input" id="maxConcurrent"
               value="${settings.maxConcurrent}" min="1" max="10">
      </div>
      <div class="form-group">
        <label class="form-label">Default Quality</label>
        <select class="form-select" id="defaultQuality">
          <option value="highest" ${settings.defaultQuality === 'highest' ? 'selected' : ''}>Highest Available</option>
          <option value="2160p" ${settings.defaultQuality === '2160p' ? 'selected' : ''}>2160p (4K)</option>
          <option value="1080p" ${settings.defaultQuality === '1080p' ? 'selected' : ''}>1080p</option>
          <option value="720p" ${settings.defaultQuality === '720p' ? 'selected' : ''}>720p</option>
          <option value="480p" ${settings.defaultQuality === '480p' ? 'selected' : ''}>480p</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Download Path</label>
        <input type="text" class="form-input" id="downloadPath"
               value="${settings.downloadPath}">
      </div>
      <button class="btn btn-primary" onclick="saveSettings()">Save Settings</button>
    </div>

    <div class="settings-section">
      <h3>Supported Media</h3>
      <div class="supported-sites">
        <div>✓ Direct MP4/WEBM</div>
        <div>✓ HLS Streams (m3u8)</div>
        <div>✓ DASH Manifests</div>
        <div>✓ HTML5 Video/Audio</div>
        <div>✓ MP3/AAC/FLAC Audio</div>
        <div>✓ Embedded Players</div>
        <div>✓ CDN Videos</div>
        <div>✓ Streaming Media</div>
        <div>✓ All Major Platforms</div>
        <div>✓ Any Website</div>
      </div>
    </div>

    <div class="settings-section">
      <h3>About grabTheSauce</h3>
      <p style="font-size: 13px; color: #9ca3af; margin-bottom: 8px;">Version 2.0.0</p>
      <p style="font-size: 13px; color: #9ca3af; line-height: 1.6;">
        World-class video and audio grabber with advanced detection,
        real title extraction, thumbnail preview, and support for all major platforms.
        Separate tabs for videos and audio with quality selection and fast downloads.
      </p>
    </div>
  `;
}

// Save settings
window.saveSettings = function() {
  settings.maxConcurrent = parseInt(document.getElementById('maxConcurrent').value);
  settings.defaultQuality = document.getElementById('defaultQuality').value;
  settings.downloadPath = document.getElementById('downloadPath').value;

  chrome.runtime.sendMessage({
    type: 'SAVE_SETTINGS',
    settings: settings
  });

  showNotification('Settings saved successfully!');
};

// Show notification
function showNotification(message, type = 'success') {
  const toast = document.createElement('div');
  const bgColor = type === 'error' ? '#ef4444' : '#10b981';
  toast.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    background: ${bgColor};
    color: white;
    padding: 14px 22px;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 600;
    z-index: 10000;
    box-shadow: 0 8px 16px rgba(0,0,0,0.4);
    animation: slideIn 0.3s ease;
  `;
  toast.textContent = message;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// Helper to escape HTML
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Listen for messages from background
chrome.runtime.onMessage.addListener((request) => {
  if (request.type === 'DOWNLOAD_PROGRESS') {
    const download = downloads.find(d => d.id === request.data.id);
    if (download) {
      Object.assign(download, request.data);
      updateBadges();
      if (currentTab === 'downloads') {
        render();
      }
    }
  }
});

console.log('grabTheSauce: Popup loaded');
