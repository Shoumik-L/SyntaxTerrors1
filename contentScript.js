// Enhanced contentScript.js with better error handling and debugging
console.log('📚 YouTube Study Mode Pro - Content Script loaded at', new Date().toISOString());

class YouTubeStudyMode {
  constructor() {
    this.isActive = false;
    this.videoId = null;
    this.notes = [];
    this.studyStartTime = null;
    this.studyDuration = 0;
    this.notePanel = null;
    this.isInitialized = false;
    this.retryCount = 0;
    this.maxRetries = 5;
    
    this.init();
  }

  async init() {
    console.log('Initializing YouTube Study Mode...');
    
    // Wait for page to be ready
    if (document.readyState === 'loading') {
      await new Promise(resolve => {
        document.addEventListener('DOMContentLoaded', resolve, { once: true });
      });
    }
    
    // Wait a bit more for YouTube's dynamic content
    await this.waitForYouTube();
    
    this.updateVideoInfo();
    this.setupMessageListener();
    this.setupURLListener();
    this.setupStudyTimer();
    this.isInitialized = true;
    
    console.log('YouTube Study Mode initialized successfully');
  }

  async waitForYouTube() {
    return new Promise((resolve) => {
      const checkYouTube = () => {
        if (this.retryCount >= this.maxRetries) {
          console.warn('Max retries reached, proceeding anyway');
          resolve();
          return;
        }

        const hasVideo = document.querySelector('video') || 
                         document.querySelector('ytd-player') ||
                         window.location.href.includes('youtube.com');
        
        if (hasVideo) {
          console.log('YouTube elements detected');
          resolve();
        } else {
          this.retryCount++;
          console.log(`Waiting for YouTube... (${this.retryCount}/${this.maxRetries})`);
          setTimeout(checkYouTube, 1000);
        }
      };
      
      checkYouTube();
    });
  }

  updateVideoInfo() {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const videoId = urlParams.get('v') || this.extractVideoIdFromURL();
      
      console.log('Current video ID:', videoId);
      
      if (videoId && videoId !== this.videoId) {
        this.videoId = videoId;
        this.loadNotesForVideo();
        if (this.isActive && this.notePanel) {
          this.updateNotePanel();
        }
      }
    } catch (error) {
      console.error('Error updating video info:', error);
    }
  }

  extractVideoIdFromURL() {
    const url = window.location.href;
    const patterns = [
      /[?&]v=([^&#]*)/,
      /\/embed\/([^?&#]*)/,
      /\/v\/([^?&#]*)/,
      /youtu\.be\/([^?&#]*)/
    ];
    
    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) {
        return match[1];
      }
    }
    
    return null;
  }

  setupURLListener() {
    let lastUrl = location.href;
    
    // Use both MutationObserver and popstate for better URL change detection
    const observer = new MutationObserver(() => {
      const currentUrl = location.href;
      if (currentUrl !== lastUrl) {
        lastUrl = currentUrl;
        console.log('URL changed to:', currentUrl);
        setTimeout(() => this.updateVideoInfo(), 500);
      }
    });
    
    observer.observe(document, { 
      subtree: true, 
      childList: true 
    });

    // Also listen for popstate events
    window.addEventListener('popstate', () => {
      setTimeout(() => this.updateVideoInfo(), 100);
    });
  }

  setupStudyTimer() {
    setInterval(() => {
      if (this.isActive && this.studyStartTime) {
        this.studyDuration = Math.floor((Date.now() - this.studyStartTime) / 1000);
        this.updateStudyTimer();
        // Save duration periodically
        this.saveNotesForVideo();
      }
    }, 5000); // Update every 5 seconds instead of 1 second for better performance
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      console.log('Content script received message:', message);
      
      // Ensure we respond asynchronously
      setTimeout(() => {
        try {
          switch (message.type) {
            case 'YSM_GET_CONTEXT':
              this.handleGetContext(sendResponse);
              break;
            case 'YSM_TOGGLE':
              this.handleToggle(sendResponse);
              break;
            case 'YSM_ADD_NOTE':
              this.handleAddNote(message.payload, sendResponse);
              break;
            case 'YSM_DELETE_NOTE':
              this.handleDeleteNote(message.payload, sendResponse);
              break;
            case 'YSM_EXPORT':
              this.handleExport(message.payload, sendResponse);
              break;
            case 'YSM_CREATE_FLASHCARDS':
              this.handleCreateFlashcards(sendResponse);
              break;
            case 'YSM_GENERATE_SUMMARY':
              this.handleGenerateSummary(sendResponse);
              break;
            default:
              sendResponse({ error: 'Unknown message type' });
          }
        } catch (error) {
          console.error('Error handling message:', error);
          sendResponse({ error: error.message });
        }
      }, 10);
      
      return true; // Keep message channel open
    });
  }

  handleGetContext(sendResponse) {
    const context = {
      active: this.isActive,
      videoId: this.videoId,
      title: document.title || 'YouTube',
      url: window.location.href,
      noteCount: this.notes.length,
      studyDuration: this.studyDuration,
      isInitialized: this.isInitialized
    };
    
    console.log('Sending context:', context);
    sendResponse(context);
  }

  handleToggle(sendResponse) {
    try {
      this.isActive = !this.isActive;
      
      if (this.isActive) {
        this.enableStudyMode();
      } else {
        this.disableStudyMode();
      }
      
      const response = { 
        active: this.isActive,
        message: this.isActive ? 'Study mode enabled' : 'Study mode disabled',
        studyDuration: this.studyDuration
      };
      
      console.log('Toggle response:', response);
      sendResponse(response);
    } catch (error) {
      console.error('Error toggling study mode:', error);
      sendResponse({ error: error.message });
    }
  }

  handleAddNote(payload, sendResponse) {
    try {
      if (!this.videoId) {
        // Try to get video ID again
        this.updateVideoInfo();
        if (!this.videoId) {
          sendResponse({ error: 'No video detected. Please make sure you are on a YouTube video page.' });
          return;
        }
      }

      const note = {
        id: Date.now().toString(),
        text: payload.text,
        timestamp: this.getCurrentVideoTime(),
        createdAt: new Date().toISOString(),
        priority: payload.priority || 'normal'
      };

      this.notes.push(note);
      this.saveNotesForVideo();
      
      if (this.notePanel) {
        this.updateNotePanel();
      }
      
      this.showNotification(`Note added at ${this.formatTime(note.timestamp)}`);
      
      sendResponse({ 
        success: true, 
        note: note,
        totalNotes: this.notes.length
      });
    } catch (error) {
      console.error('Error adding note:', error);
      sendResponse({ error: error.message });
    }
  }

  handleDeleteNote(payload, sendResponse) {
    try {
      const noteIndex = this.notes.findIndex(note => note.id === payload.noteId);
      if (noteIndex !== -1) {
        this.notes.splice(noteIndex, 1);
        this.saveNotesForVideo();
        
        if (this.notePanel) {
          this.updateNotePanel();
        }
        
        this.showNotification('Note deleted');
        sendResponse({ success: true, totalNotes: this.notes.length });
      } else {
        sendResponse({ error: 'Note not found' });
      }
    } catch (error) {
      console.error('Error deleting note:', error);
      sendResponse({ error: error.message });
    }
  }

  handleCreateFlashcards(sendResponse) {
    try {
      if (this.notes.length === 0) {
        sendResponse({ error: 'No notes available for flashcards' });
        return;
      }

      const flashcards = this.notes.map((note, index) => ({
        id: `flashcard_${note.id}`,
        front: `Note ${index + 1} (${this.formatTime(note.timestamp)})`,
        back: note.text,
        timestamp: note.timestamp
      }));

      sendResponse({ 
        success: true, 
        flashcards: flashcards,
        count: flashcards.length
      });
    } catch (error) {
      console.error('Error creating flashcards:', error);
      sendResponse({ error: error.message });
    }
  }

  handleGenerateSummary(sendResponse) {
    try {
      if (this.notes.length === 0) {
        sendResponse({ error: 'No notes available for summary' });
        return;
      }

      const summary = {
        totalNotes: this.notes.length,
        videoTitle: document.title || 'YouTube Video',
        studyDuration: this.formatTime(this.studyDuration),
        keyPoints: this.notes.slice(0, 5).map(note => note.text),
        timeRange: this.notes.length > 0 ? {
          start: this.formatTime(Math.min(...this.notes.map(n => n.timestamp))),
          end: this.formatTime(Math.max(...this.notes.map(n => n.timestamp)))
        } : null,
        summary: `Study session summary: ${this.notes.length} notes taken over ${this.formatTime(this.studyDuration)} of study time.`
      };

      sendResponse({ success: true, summary: summary });
    } catch (error) {
      console.error('Error generating summary:', error);
      sendResponse({ error: error.message });
    }
  }

  handleExport(payload, sendResponse) {
    try {
      if (!this.videoId || this.notes.length === 0) {
        sendResponse({ error: 'No notes to export' });
        return;
      }

      const exportData = {
        videoId: this.videoId,
        videoTitle: document.title || 'YouTube Video',
        videoUrl: window.location.href,
        notes: this.notes,
        studyDuration: this.studyDuration,
        exportedAt: new Date().toISOString()
      };

      if (payload.format === 'json') {
        this.downloadFile(
          JSON.stringify(exportData, null, 2),
          `youtube-study-notes-${this.videoId}.json`,
          'application/json'
        );
      } else if (payload.format === 'md') {
        const markdown = this.convertToMarkdown(exportData);
        this.downloadFile(
          markdown,
          `youtube-study-notes-${this.videoId}.md`,
          'text/markdown'
        );
      }

      sendResponse({ success: true });
    } catch (error) {
      console.error('Error exporting notes:', error);
      sendResponse({ error: error.message });
    }
  }

  enableStudyMode() {
    document.body.classList.add('ysm-study-mode');
    this.studyStartTime = Date.now();
    this.createNotePanel();
    console.log('Study mode enabled');
  }

  disableStudyMode() {
    document.body.classList.remove('ysm-study-mode');
    this.removeNotePanel();
    console.log('Study mode disabled');
  }

  createNotePanel() {
    if (this.notePanel) return;

    this.notePanel = document.createElement('div');
    this.notePanel.id = 'ysm-panel';
    this.notePanel.innerHTML = `
      <div id="ysm-header">
        <h3>📚 Study Notes</h3>
        <div id="ysm-study-timer">0:00</div>
        <button id="ysm-close">✕</button>
      </div>
      <div id="ysm-content">
        <div id="ysm-notes"></div>
      </div>
      <div id="ysm-footer">
        <input type="text" id="ysm-newnote" placeholder="Add note at current time...">
        <button id="ysm-add">Add</button>
      </div>
    `;

    document.body.appendChild(this.notePanel);

    // Add event listeners
    const closeBtn = document.getElementById('ysm-close');
    const addBtn = document.getElementById('ysm-add');
    const noteInput = document.getElementById('ysm-newnote');

    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.isActive = false;
        this.disableStudyMode();
      });
    }

    if (addBtn) {
      addBtn.addEventListener('click', () => {
        this.addNoteFromPanel();
      });
    }

    if (noteInput) {
      noteInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          this.addNoteFromPanel();
        }
      });
    }

    this.updateNotePanel();
  }

  removeNotePanel() {
    if (this.notePanel) {
      this.notePanel.remove();
      this.notePanel = null;
    }
  }

  updateNotePanel() {
    if (!this.notePanel) return;

    const notesContainer = document.getElementById('ysm-notes');
    if (!notesContainer) return;

    if (this.notes.length === 0) {
      notesContainer.innerHTML = '<div class="ysm-empty">No notes yet. Start taking notes!</div>';
      return;
    }

    notesContainer.innerHTML = this.notes.map(note => `
      <div class="ysm-note ${note.priority === 'high' ? 'ysm-priority-high' : note.priority === 'low' ? 'ysm-priority-low' : ''}">
        <div class="ysm-note-header">
          <span class="ysm-timestamp" data-time="${note.timestamp}">${this.formatTime(note.timestamp)}</span>
          <div class="ysm-note-actions">
            <button class="ysm-action-btn ysm-delete-btn" data-id="${note.id}">🗑️</button>
          </div>
        </div>
        <div class="ysm-note-content">${this.escapeHtml(note.text)}</div>
      </div>
    `).join('');

    // Add event listeners for timestamps and actions
    const timestamps = notesContainer.querySelectorAll('.ysm-timestamp');
    timestamps.forEach(timestamp => {
      timestamp.addEventListener('click', (e) => {
        const time = parseInt(e.target.dataset.time);
        this.seekToTime(time);
      });
    });

    const deleteButtons = notesContainer.querySelectorAll('.ysm-delete-btn');
    deleteButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const noteId = e.target.dataset.id;
        this.deleteNote(noteId);
      });
    });
  }

  updateStudyTimer() {
    const timerElement = document.getElementById('ysm-study-timer');
    if (timerElement) {
      timerElement.textContent = this.formatTime(this.studyDuration);
    }
  }

  addNoteFromPanel() {
    const input = document.getElementById('ysm-newnote');
    if (!input) return;
    
    const text = input.value.trim();
    if (!text) return;

    const note = {
      id: Date.now().toString(),
      text: text,
      timestamp: this.getCurrentVideoTime(),
      createdAt: new Date().toISOString(),
      priority: 'normal'
    };

    this.notes.push(note);
    this.saveNotesForVideo();
    this.updateNotePanel();
    this.showNotification(`Note added at ${this.formatTime(note.timestamp)}`);
    
    input.value = '';
  }

  deleteNote(noteId) {
    const noteIndex = this.notes.findIndex(note => note.id === noteId);
    if (noteIndex !== -1) {
      this.notes.splice(noteIndex, 1);
      this.saveNotesForVideo();
      this.updateNotePanel();
      this.showNotification('Note deleted');
    }
  }

  seekToTime(seconds) {
    const video = document.querySelector('video');
    if (video) {
      video.currentTime = seconds;
      this.showNotification(`Jumped to ${this.formatTime(seconds)}`);
    }
  }

  showNotification(message) {
    const notification = document.createElement('div');
    notification.className = 'ysm-notification ysm-show';
    notification.textContent = message;
    document.body.appendChild(notification);

    setTimeout(() => {
      notification.classList.remove('ysm-show');
      setTimeout(() => {
        if (notification.parentNode) {
          notification.remove();
        }
      }, 300);
    }, 2000);
  }

  getCurrentVideoTime() {
    const video = document.querySelector('video');
    return video ? Math.floor(video.currentTime) : 0;
  }

  async loadNotesForVideo() {
    if (!this.videoId) return;
    
    try {
      const key = `ysm_${this.videoId}`;
      const result = await chrome.storage.local.get(key);
      const data = result[key];
      
      this.notes = data?.notes || [];
      this.studyDuration = data?.studyDuration || 0;
      
      console.log(`Loaded ${this.notes.length} notes for video ${this.videoId}`);
    } catch (error) {
      console.error('Failed to load notes:', error);
      this.notes = [];
    }
  }

  async saveNotesForVideo() {
    if (!this.videoId) return;
    
    try {
      const key = `ysm_${this.videoId}`;
      const data = {
        videoId: this.videoId,
        title: document.title || 'YouTube Video',
        url: window.location.href,
        notes: this.notes,
        studyDuration: this.studyDuration,
        lastUpdated: new Date().toISOString()
      };
      
      await chrome.storage.local.set({ [key]: data });
      console.log(`Saved ${this.notes.length} notes for video ${this.videoId}`);
    } catch (error) {
      console.error('Failed to save notes:', error);
    }
  }

  convertToMarkdown(exportData) {
    let markdown = `# ${exportData.videoTitle}\n\n`;
    markdown += `**Video URL:** ${exportData.videoUrl}\n`;
    markdown += `**Video ID:** ${exportData.videoId}\n`;
    markdown += `**Study Duration:** ${this.formatTime(exportData.studyDuration)}\n`;
    markdown += `**Exported:** ${new Date(exportData.exportedAt).toLocaleString()}\n\n`;
    markdown += `## Notes (${exportData.notes.length})\n\n`;

    exportData.notes.forEach((note, index) => {
      const timestamp = this.formatTime(note.timestamp);
      markdown += `### ${index + 1}. [${timestamp}] ${note.text}\n`;
      if (note.priority && note.priority !== 'normal') {
        markdown += `   **Priority:** ${note.priority}\n`;
      }
      markdown += '\n';
    });

    return markdown;
  }

  formatTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    } else {
      return `${minutes}:${secs.toString().padStart(2, '0')}`;
    }
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  downloadFile(content, filename, mimeType) {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading file:', error);
    }
  }
}

// Initialize with better error handling
try {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      window.youtubeStudyMode = new YouTubeStudyMode();
    });
  } else {
    window.youtubeStudyMode = new YouTubeStudyMode();
  }
} catch (error) {
  console.error('Failed to initialize YouTube Study Mode:', error);
}