# grabTheSauce

A powerful browser extension to grab video and audio from any website. Simple, clean, and works everywhere.

## What it does

Detects and downloads video and audio files from websites you visit. No complicated setup - just install and use.

## Features

- **Separate tabs** for videos and audio
- **Real titles** extracted from the page
- **Thumbnails** so you know what you're downloading
- **Quality selection** when available
- **Works on any site** - YouTube, social media, news sites, anywhere
- **Clean dark interface** that's easy on the eyes

## Installation

1. Download or clone this repository
2. Open Chrome and go to `chrome://extensions`
3. Enable "Developer mode" (top right corner)
4. Click "Load unpacked"
5. Select the extension folder

## How to use

1. Visit any website with video or audio
2. Click the extension icon
3. Videos appear in the "Videos" tab, audio in the "Audio" tab
4. Click "Download" on any item
5. Choose quality if available
6. Done!

## Supported Media

- Direct video files (MP4, WEBM, etc.)
- Streaming formats (HLS, DASH)
- Audio files (MP3, AAC, FLAC)
- HTML5 video/audio players
- Embedded content
- Pretty much any video or audio on the web

## Technical Details

- Pure JavaScript, no external dependencies
- Uses Chrome Extension Manifest V3
- Intercepts network requests to catch media URLs
- Extracts metadata from page content
- Generic detection patterns work across all sites

## Privacy

This extension runs entirely locally. Nothing is sent to external servers. All detection and downloads happen on your machine.

## Development Status

Currently in active development. If you find bugs or have suggestions, feel free to open an issue.

## License

For personal use only. Not for commercial distribution.

## Credits

Built as a universal media grabber that respects user privacy and works on any website without hardcoded site-specific code.
