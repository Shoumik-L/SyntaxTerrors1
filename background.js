// background.js - Enhanced Service Worker for YouTube Study Mode Pro
console.log('📚 YouTube Study Mode Pro - Background script loaded');

class StudyModeBackground {
  constructor() {
    this.setupEventListeners();
    this.initializeStorage();
  }

  setupEventListeners() {
    // Handle extension installation/update
    chrome.runtime.onInstalled.addListener(this.handleInstallation.bind(this));
    
    // Handle messages from content scripts and popup
    chrome.runtime.onMessage.addListener(this.handleMessage.bind(this));
    
    // Handle keyboard shortcuts
    chrome.commands.onCommand.addListener(this.handleCommand.bind(this));
    
    // Handle tab updates for YouTube detection
    chrome.tabs.onUpdated.addListener(this.handleTabUpdate.bind(this));
    
    // Handle storage changes for sync across tabs
    chrome.storage.onChanged.addListener(this.handleStorageChange.bind(this));
  }

  async initializeStorage() {
    try {
      const result = await chrome.storage.local.get(['studyModeSettings']);
      if (!result.studyModeSettings) {
        await chrome.storage.local.set({
          studyModeSettings: {
            version: '2.0.0',
            autoEnableStudyMode: false,
            keyboardShortcuts: true,
            darkMode: true,
            fontSize: 'medium',
            noteTemplates: [],
            exportFormat: 'markdown',
            aiSummary: false,
            transcriptSync: true,
            focusMode: 'moderate'
          }
        });
      }
    } catch (error) {
      console.error('Failed to initialize storage:', error);
    }
  }

  handleInstallation(details) {
    if (details.reason === 'install') {
      // Open welcome page on first install
      chrome.tabs.create({
        url: chrome.runtime.getURL('welcome.html')
      });
    }
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      switch (message.type) {
        case 'YSM_BROADCAST_TO_ACTIVE':
          return await this.broadcastToActiveTab(message.payload);
        
        case 'YSM_GET_ACTIVE_TAB_INFO':
          return await this.getActiveTabInfo();
        
        case 'YSM_EXPORT_NOTES':
          return await this.handleExportNotes(message.payload);
        
        case 'YSM_SYNC_NOTES':
          return await this.syncNotesAcrossTabs(message.payload);
        
        case 'YSM_GET_TRANSCRIPT':
          return await this.getVideoTranscript(message.payload);
        
        case 'YSM_GENERATE_SUMMARY':
          return await this.generateNoteSummary(message.payload);
        
        default:
          console.warn('Unknown message type:', message.type);
          return { error: 'Unknown message type' };
      }
    } catch (error) {
      console.error('Message handling error:', error);
      return { error: error.message };
    }
  }

  async handleCommand(command) {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!this.isYouTubeTab(activeTab)) return;

      switch (command) {
        case 'toggle-study-mode':
          await this.sendToTab(activeTab.id, { type: 'YSM_TOGGLE' });
          break;
        
        case 'quick-note':
          await this.sendToTab(activeTab.id, { type: 'YSM_QUICK_NOTE' });
          break;
        
        case 'toggle-transcript':
          await this.sendToTab(activeTab.id, { type: 'YSM_TOGGLE_TRANSCRIPT' });
          break;
      }
    } catch (error) {
      console.error('Command handling error:', error);
    }
  }

  async handleTabUpdate(tabId, changeInfo, tab) {
    if (changeInfo.status === 'complete' && this.isYouTubeTab(tab)) {
      // Check if auto-enable is configured
      const settings = await this.getSettings();
      if (settings.autoEnableStudyMode) {
        setTimeout(() => {
          this.sendToTab(tabId, { type: 'YSM_AUTO_ENABLE' });
        }, 1000);
      }
    }
  }

  handleStorageChange(changes, namespace) {
    if (namespace === 'local') {
      // Broadcast storage changes to all YouTube tabs
      chrome.tabs.query({ url: '*://*.youtube.com/*' }, (tabs) => {
        tabs.forEach(tab => {
          this.sendToTab(tab.id, {
            type: 'YSM_STORAGE_CHANGED',
            payload: changes
          });
        });
      });
    }
  }

  async broadcastToActiveTab(payload) {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (activeTab && this.isYouTubeTab(activeTab)) {
        return await this.sendToTab(activeTab.id, payload);
      }
      return { error: 'No active YouTube tab found' };
    } catch (error) {
      console.error('Broadcast error:', error);
      return { error: error.message };
    }
  }

  async getActiveTabInfo() {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      return {
        isYouTube: this.isYouTubeTab(activeTab),
        tabId: activeTab?.id,
        url: activeTab?.url,
        title: activeTab?.title
      };
    } catch (error) {
      return { error: error.message };
    }
  }

  async handleExportNotes(payload) {
    try {
      const { videoId, format, notes, videoTitle } = payload;
      
      // Generate filename with timestamp
      const timestamp = new Date().toISOString().split('T')[0];
      const filename = `YouTube_Notes_${this.sanitizeFilename(videoTitle)}_${timestamp}`;
      
      let content, mimeType;
      
      switch (format) {
        case 'markdown':
          content = this.generateMarkdown(notes, videoTitle, payload.videoUrl);
          mimeType = 'text/markdown';
          break;
        
        case 'json':
          content = JSON.stringify({
            videoId,
            title: videoTitle,
            url: payload.videoUrl,
            exportDate: new Date().toISOString(),
            notes
          }, null, 2);
          mimeType = 'application/json';
          break;
        
        case 'pdf':
          // Would integrate with jsPDF for PDF generation
          return { error: 'PDF export requires premium version' };
        
        default:
          throw new Error('Unsupported export format');
      }

      return {
        content,
        filename: `${filename}.${format}`,
        mimeType
      };
    } catch (error) {
      return { error: error.message };
    }
  }

  async syncNotesAcrossTabs(payload) {
    try {
      const { videoId, notes } = payload;
      
      // Update storage
      await chrome.storage.local.set({
        [`ysm_${videoId}`]: {
          videoId,
          notes,
          lastModified: Date.now(),
          url: payload.url,
          title: payload.title
        }
      });

      // Broadcast to other tabs with same video
      const tabs = await chrome.tabs.query({ url: `*://youtube.com/watch*v=${videoId}*` });
      tabs.forEach(tab => {
        this.sendToTab(tab.id, {
          type: 'YSM_NOTES_SYNCED',
          payload: { videoId, notes }
        });
      });

      return { success: true };
    } catch (error) {
      return { error: error.message };
    }
  }

  async getVideoTranscript(payload) {
    // Placeholder for transcript fetching
    // In a real implementation, this would fetch from YouTube's transcript API
    return {
      transcript: [
        { time: 0, text: "Welcome to this video..." },
        { time: 30, text: "Today we'll be discussing..." }
      ]
    };
  }

  async generateNoteSummary(payload) {
    // Placeholder for AI-powered summary generation
    // In a real implementation, this would integrate with OpenAI or similar
    const { notes } = payload;
    return {
      summary: `Summary of ${notes.length} notes covering key topics...`,
      keyPoints: notes.slice(0, 5).map(note => note.text),
      suggestedTags: ['education', 'study', 'notes']
    };
  }

  async sendToTab(tabId, message) {
    try {
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (error) {
      console.error('Failed to send message to tab:', tabId, error);
      return { error: 'Failed to communicate with tab' };
    }
  }

  async getSettings() {
    try {
      const result = await chrome.storage.local.get(['studyModeSettings']);
      return result.studyModeSettings || {};
    } catch (error) {
      console.error('Failed to get settings:', error);
      return {};
    }
  }

  isYouTubeTab(tab) {
    return tab && tab.url && (
      tab.url.includes('youtube.com') || 
      tab.url.includes('youtu.be')
    );
  }

  sanitizeFilename(name) {
    return name.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_');
  }

  generateMarkdown(notes, title, url) {
    const lines = [
      `# ${title}`,
      `**URL:** ${url}`,
      `**Export Date:** ${new Date().toLocaleDateString()}`,
      `**Total Notes:** ${notes.length}`,
      '',
      '## Notes',
      ''
    ];

    notes.forEach((note, index) => {
      const timestamp = this.formatTime(note.timestamp || note.t || 0);
      const tags = note.tags ? ` #${note.tags.join(' #')}` : '';
      lines.push(`### ${index + 1}. [${timestamp}] ${note.text}${tags}`);
      if (note.description) {
        lines.push(`   ${note.description}`);
      }
      lines.push('');
    });

    return lines.join('\n');
  }

  formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m}:${s.toString().padStart(2, '0')}`;
  }
}

// Initialize the background service
new StudyModeBackground();