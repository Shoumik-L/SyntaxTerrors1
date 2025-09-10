// popup.js - Robust popup with better error handling and debugging
class PopupController {
    constructor() {
        this.isYouTubeTab = false;
        this.currentContext = null;
        this.currentTab = null;
        this.retryCount = 0;
        this.maxRetries = 3;
        this.init();
    }

    async init() {
        console.log('Popup initializing...');
        try {
            await this.getCurrentTab();
            await this.checkYouTubeTab();
            
            if (this.isYouTubeTab) {
                await this.loadContextWithRetry();
                this.setupEventListeners();
                this.showMainContent();
            } else {
                this.showError('Please navigate to a YouTube video page to use Study Mode Pro');
            }
        } catch (error) {
            console.error('Initialization error:', error);
            this.showError('Failed to initialize extension. Try refreshing the YouTube page.');
        }
    }

    async getCurrentTab() {
        try {
            const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
            this.currentTab = tabs[0];
            console.log('Current tab:', this.currentTab?.url);
        } catch (error) {
            console.error('Error getting current tab:', error);
            throw error;
        }
    }

    async checkYouTubeTab() {
        try {
            if (!this.currentTab) {
                await this.getCurrentTab();
            }
            
            this.isYouTubeTab = this.currentTab && (
                this.currentTab.url.includes('youtube.com') || 
                this.currentTab.url.includes('youtu.be')
            );
            
            console.log('Is YouTube tab:', this.isYouTubeTab, this.currentTab?.url);
            return this.isYouTubeTab;
        } catch (error) {
            console.error('Error checking tab:', error);
            return false;
        }
    }

    async loadContextWithRetry() {
        for (let i = 0; i < this.maxRetries; i++) {
            try {
                console.log(`Loading context, attempt ${i + 1}/${this.maxRetries}`);
                await this.loadContext();
                return; // Success, exit retry loop
            } catch (error) {
                console.error(`Context load attempt ${i + 1} failed:`, error);
                
                if (i === this.maxRetries - 1) {
                    // Last attempt failed
                    throw new Error('Content script not responding. Please refresh the YouTube page and try again.');
                }
                
                // Wait before retrying
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }
    }

    async loadContext() {
        try {
            const response = await this.sendMessageToTab({ type: 'YSM_GET_CONTEXT' });
            console.log('Context loaded:', response);
            
            if (!response) {
                throw new Error('No response from content script');
            }
            
            this.currentContext = response;
            this.updateUI();
        } catch (error) {
            console.error('Error loading context:', error);
            throw error;
        }
    }

    async sendMessageToTab(message, timeout = 5000) {
        return new Promise((resolve, reject) => {
            if (!this.currentTab || !this.currentTab.id) {
                reject(new Error('No active tab'));
                return;
            }

            const timeoutId = setTimeout(() => {
                reject(new Error('Message timeout - content script may not be loaded'));
            }, timeout);

            chrome.tabs.sendMessage(this.currentTab.id, message, (response) => {
                clearTimeout(timeoutId);
                
                if (chrome.runtime.lastError) {
                    console.error('Chrome runtime error:', chrome.runtime.lastError);
                    reject(new Error(`Content script error: ${chrome.runtime.lastError.message}`));
                } else if (response && response.error) {
                    reject(new Error(response.error));
                } else if (!response) {
                    reject(new Error('Content script not responding - please refresh the page'));
                } else {
                    resolve(response);
                }
            });
        });
    }

    updateUI() {
        if (!this.currentContext) return;

        try {
            // Update status indicator
            const statusIndicator = document.getElementById('status-indicator');
            const statusText = statusIndicator?.querySelector('span:last-child');
            const statusIcon = statusIndicator?.querySelector('span:first-child');

            if (statusIndicator && statusText && statusIcon) {
                if (this.currentContext.active) {
                    statusIndicator.className = 'status-indicator active';
                    statusText.textContent = 'Study Mode Active';
                    statusIcon.textContent = '🎯';
                } else {
                    statusIndicator.className = 'status-indicator inactive';
                    statusText.textContent = 'Inactive';
                    statusIcon.textContent = '⭕';
                }
            }

            // Update toggle button
            const toggleBtn = document.getElementById('toggle-btn');
            const toggleText = toggleBtn?.querySelector('span:last-child');
            
            if (toggleBtn && toggleText) {
                if (this.currentContext.active) {
                    toggleBtn.className = 'toggle-btn disable';
                    toggleText.textContent = 'Disable Study Mode';
                } else {
                    toggleBtn.className = 'toggle-btn enable';
                    toggleText.textContent = 'Enable Study Mode';
                }
            }

            // Update video info
            const videoTitle = document.getElementById('video-title');
            const videoUrl = document.getElementById('video-url');
            
            if (videoTitle) {
                videoTitle.textContent = this.currentContext.title || 'Unknown Video';
            }
            if (videoUrl) {
                videoUrl.textContent = this.currentContext.url || '';
            }

            // Update stats
            const notesCount = document.getElementById('notes-count');
            const studyTime = document.getElementById('study-time');
            
            if (notesCount) {
                notesCount.textContent = this.currentContext.noteCount || 0;
            }
            if (studyTime) {
                studyTime.textContent = this.formatDuration(this.currentContext.studyDuration || 0);
            }
        } catch (error) {
            console.error('Error updating UI:', error);
        }
    }

    setupEventListeners() {
        try {
            // Toggle button
            const toggleBtn = document.getElementById('toggle-btn');
            if (toggleBtn) {
                toggleBtn.addEventListener('click', () => this.handleToggleStudyMode());
            }

            // Add note button
            const addNoteBtn = document.getElementById('add-note-btn');
            if (addNoteBtn) {
                addNoteBtn.addEventListener('click', () => this.addNote());
            }

            // Note input enter key
            const noteInput = document.getElementById('note-input');
            if (noteInput) {
                noteInput.addEventListener('keypress', (e) => {
                    if (e.key === 'Enter') {
                        this.addNote();
                    }
                });
            }

            // Export buttons
            const exportMdBtn = document.getElementById('export-md-btn');
            const exportJsonBtn = document.getElementById('export-json-btn');
            
            if (exportMdBtn) {
                exportMdBtn.addEventListener('click', () => this.exportNotes('md'));
            }
            if (exportJsonBtn) {
                exportJsonBtn.addEventListener('click', () => this.exportNotes('json'));
            }

            // Feature buttons
            const flashcardsBtn = document.getElementById('flashcards-btn');
            const summaryBtn = document.getElementById('summary-btn');
            
            if (flashcardsBtn) {
                flashcardsBtn.addEventListener('click', () => this.createFlashcards());
            }
            if (summaryBtn) {
                summaryBtn.addEventListener('click', () => this.generateSummary());
            }
        } catch (error) {
            console.error('Error setting up event listeners:', error);
        }
    }

    async handleToggleStudyMode() {
        try {
            this.showLoading();
            const response = await this.sendMessageToTab({ type: 'YSM_TOGGLE' });
            
            this.currentContext.active = response.active;
            this.currentContext.studyDuration = response.studyDuration || 0;
            this.updateUI();
            this.showSuccess(response.message);
        } catch (error) {
            console.error('Toggle error:', error);
            this.showError('Failed to toggle study mode: ' + error.message);
        } finally {
            this.hideLoading();
        }
    }

    async addNote() {
        const input = document.getElementById('note-input');
        if (!input) return;
        
        const text = input.value.trim();
        
        if (!text) {
            this.showError('Please enter a note');
            return;
        }

        try {
            this.showLoading();
            const response = await this.sendMessageToTab({
                type: 'YSM_ADD_NOTE',
                payload: { text: text }
            });
            
            this.currentContext.noteCount = response.totalNotes;
            this.updateUI();
            this.showSuccess('Note added successfully');
            input.value = '';
        } catch (error) {
            console.error('Add note error:', error);
            this.showError('Failed to add note: ' + error.message);
        } finally {
            this.hideLoading();
        }
    }

    async exportNotes(format) {
        try {
            this.showLoading();
            const response = await this.sendMessageToTab({
                type: 'YSM_EXPORT',
                payload: { format: format }
            });
            this.showSuccess(`Notes exported as ${format.toUpperCase()}`);
        } catch (error) {
            console.error('Export error:', error);
            this.showError('Failed to export notes: ' + error.message);
        } finally {
            this.hideLoading();
        }
    }

    async createFlashcards() {
        try {
            this.showLoading();
            const response = await this.sendMessageToTab({
                type: 'YSM_CREATE_FLASHCARDS'
            });
            
            if (response.flashcards && response.flashcards.length > 0) {
                this.showFlashcardsModal(response.flashcards);
            } else {
                this.showError('No notes available for flashcards');
            }
        } catch (error) {
            console.error('Flashcards error:', error);
            this.showError('Failed to create flashcards: ' + error.message);
        } finally {
            this.hideLoading();
        }
    }

    async generateSummary() {
        try {
            this.showLoading();
            const response = await this.sendMessageToTab({
                type: 'YSM_GENERATE_SUMMARY'
            });
            
            if (response.summary) {
                this.showSummaryModal(response.summary);
            } else {
                this.showError('No notes available for summary');
            }
        } catch (error) {
            console.error('Summary error:', error);
            this.showError('Failed to generate summary: ' + error.message);
        } finally {
            this.hideLoading();
        }
    }

    showFlashcardsModal(flashcards) {
        const modal = document.createElement('div');
        modal.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0,0,0,0.8); z-index: 1000;
            display: flex; align-items: center; justify-content: center;
            padding: 20px;
        `;
        
        const content = document.createElement('div');
        content.style.cssText = `
            background: #1e293b; border-radius: 12px; padding: 20px;
            max-width: 300px; max-height: 400px; overflow-y: auto;
            color: #e2e8f0;
        `;
        
        content.innerHTML = `
            <h3 style="margin-bottom: 15px; color: #3b82f6;">🃏 Flashcards (${flashcards.length})</h3>
            ${flashcards.map(card => `
                <div style="background: #0f172a; padding: 12px; margin-bottom: 10px; border-radius: 6px;">
                    <div style="font-weight: 500; margin-bottom: 5px;">${this.escapeHtml(card.front)}</div>
                    <div style="color: #94a3b8; font-size: 12px;">${this.escapeHtml(card.back)}</div>
                </div>
            `).join('')}
            <button id="close-modal" style="
                width: 100%; padding: 10px; margin-top: 15px;
                background: #3b82f6; color: white; border: none;
                border-radius: 6px; cursor: pointer;
            ">Close</button>
        `;
        
        modal.appendChild(content);
        document.body.appendChild(modal);
        
        const closeBtn = document.getElementById('close-modal');
        if (closeBtn) {
            closeBtn.onclick = () => modal.remove();
        }
        modal.onclick = (e) => e.target === modal && modal.remove();
    }

    showSummaryModal(summary) {
        const modal = document.createElement('div');
        modal.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0,0,0,0.8); z-index: 1000;
            display: flex; align-items: center; justify-content: center;
            padding: 20px;
        `;
        
        const content = document.createElement('div');
        content.style.cssText = `
            background: #1e293b; border-radius: 12px; padding: 20px;
            max-width: 350px; max-height: 500px; overflow-y: auto;
            color: #e2e8f0;
        `;
        
        content.innerHTML = `
            <h3 style="margin-bottom: 15px; color: #10b981;">📊 Study Summary</h3>
            <div style="background: #0f172a; padding: 15px; border-radius: 8px; margin-bottom: 15px;">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; text-align: center;">
                    <div>
                        <div style="font-size: 20px; font-weight: bold; color: #3b82f6;">${summary.totalNotes}</div>
                        <div style="font-size: 11px; color: #64748b;">NOTES</div>
                    </div>
                    <div>
                        <div style="font-size: 20px; font-weight: bold; color: #10b981;">${summary.studyDuration}</div>
                        <div style="font-size: 11px; color: #64748b;">TIME</div>
                    </div>
                </div>
            </div>
            <div style="margin-bottom: 15px;">
                <h4 style="color: #94a3b8; margin-bottom: 8px;">Key Points:</h4>
                ${summary.keyPoints.map(point => `
                    <div style="background: rgba(59, 130, 246, 0.1); padding: 8px; margin-bottom: 5px; border-radius: 4px; font-size: 12px;">
                        • ${this.escapeHtml(point)}
                    </div>
                `).join('')}
            </div>
            <button id="close-summary" style="
                width: 100%; padding: 10px;
                background: #10b981; color: white; border: none;
                border-radius: 6px; cursor: pointer;
            ">Close</button>
        `;
        
        modal.appendChild(content);
        document.body.appendChild(modal);
        
        const closeBtn = document.getElementById('close-summary');
        if (closeBtn) {
            closeBtn.onclick = () => modal.remove();
        }
        modal.onclick = (e) => e.target === modal && modal.remove();
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    formatDuration(seconds) {
        if (seconds < 60) return `${seconds}s`;
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return `${minutes}m`;
        const hours = Math.floor(minutes / 60);
        return `${hours}h ${minutes % 60}m`;
    }

    showMainContent() {
        const loading = document.getElementById('loading');
        const mainContent = document.getElementById('main-content');
        
        if (loading) loading.classList.add('hidden');
        if (mainContent) mainContent.classList.remove('hidden');
    }

    showLoading() {
        const loading = document.getElementById('loading');
        if (loading) loading.classList.remove('hidden');
    }

    hideLoading() {
        const loading = document.getElementById('loading');
        if (loading) loading.classList.add('hidden');
    }

    showError(message) {
        const errorEl = document.getElementById('error-message');
        if (errorEl) {
            errorEl.textContent = message;
            errorEl.classList.remove('hidden');
            setTimeout(() => errorEl.classList.add('hidden'), 8000);
        }
        console.error('Popup error:', message);
    }

    showSuccess(message) {
        const successEl = document.getElementById('success-message');
        if (successEl) {
            successEl.textContent = message;
            successEl.classList.remove('hidden');
            setTimeout(() => successEl.classList.add('hidden'), 3000);
        }
    }
}

// Initialize popup when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    console.log('Popup DOM loaded, initializing...');
    try {
        new PopupController();
    } catch (error) {
        console.error('Failed to initialize popup:', error);
    }
});