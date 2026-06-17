// Global State
let allReleases = [];
let filteredReleases = [];
let activeTypeFilter = 'all';
let searchQuery = '';
let selectedItem = null;

// DOM Elements
const elements = {
    timelineContainer: document.getElementById('timeline-container'),
    releasesList: document.getElementById('releases-list'),
    loadingSpinner: document.getElementById('loading-spinner'),
    emptyState: document.getElementById('empty-state'),
    errorState: document.getElementById('error-state'),
    errorMessage: document.getElementById('error-message'),
    
    // Header & Actions
    refreshBtn: document.getElementById('refresh-btn'),
    retryBtn: document.getElementById('retry-btn'),
    cacheTimeLabel: document.getElementById('cache-time-label'),
    statusPulse: document.getElementById('status-pulse'),
    
    // Sidebar Search & Filters
    searchInput: document.getElementById('search-input'),
    clearSearch: document.getElementById('clear-search'),
    typeFilters: document.getElementById('type-filters'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    
    // Overview metrics
    statTotalReleases: document.getElementById('stat-total-releases'),
    statTotalItems: document.getElementById('stat-total-items'),
    statFeatures: document.getElementById('stat-features'),
    statIssues: document.getElementById('stat-issues'),
    
    // Drawer
    tweetDrawer: document.getElementById('tweet-drawer'),
    drawerOverlay: document.getElementById('drawer-overlay'),
    closeDrawer: document.getElementById('close-drawer'),
    previewNoteDate: document.getElementById('preview-note-date'),
    previewNoteType: document.getElementById('preview-note-type'),
    previewNoteText: document.getElementById('preview-note-text'),
    
    // Composer
    tweetTextarea: document.getElementById('tweet-textarea'),
    templateSelector: document.querySelector('.template-selector'),
    characterCount: document.getElementById('character-count'),
    characterProgress: document.getElementById('character-progress'),
    copyTweetBtn: document.getElementById('copy-tweet-btn'),
    tweetIntentBtn: document.getElementById('tweet-intent-btn'),
    
    // Toast & Utilities
    toast: document.getElementById('toast'),
    toastMessage: document.getElementById('toast-message'),
    backToTop: document.getElementById('back-to-top')
};

// SVG Progress Ring calculations
const RING_RADIUS = 11;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// Initialize SVG stroke dash settings
if (elements.characterProgress) {
    elements.characterProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`;
    elements.characterProgress.style.strokeDashoffset = RING_CIRCUMFERENCE;
}

// ----------------------------------------------------
// Data Fetching
// ----------------------------------------------------

async function fetchReleases(forceRefresh = false) {
    showLoading();
    
    try {
        const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const result = await response.json();
        
        if (result.status === 'success') {
            allReleases = result.data;
            updateCacheStatus(result.last_fetched, result.source);
            renderDashboard();
        } else {
            throw new Error(result.message || 'Unknown server error');
        }
    } catch (error) {
        console.error('Fetch error:', error);
        showError(error.message);
    }
}

function updateCacheStatus(timeStr, source) {
    if (!timeStr) return;
    
    // Parse time
    const date = new Date(timeStr.replace(/-/g, '/'));
    const formattedTime = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    
    let sourceLabel = '';
    if (source === 'live') {
        sourceLabel = 'Refreshed Live';
        elements.statusPulse.className = 'pulse-indicator live';
    } else if (source === 'cache') {
        sourceLabel = 'Cached';
        elements.statusPulse.className = 'pulse-indicator live';
    } else {
        sourceLabel = 'Offline Cache';
        elements.statusPulse.className = 'pulse-indicator loading';
    }
    
    elements.cacheTimeLabel.textContent = `${sourceLabel}: ${formattedTime}`;
}

// ----------------------------------------------------
// Rendering & Filtering
// ----------------------------------------------------

function renderDashboard() {
    // Process search & filters
    filterData();
    
    // Update overview stats
    updateStats();
    
    // Render timeline
    if (filteredReleases.length === 0) {
        showEmpty();
        return;
    }
    
    showTimeline();
    elements.releasesList.innerHTML = '';
    
    filteredReleases.forEach((dayEntry, dayIndex) => {
        const dayBlock = document.createElement('div');
        dayBlock.className = 'day-block';
        dayBlock.style.animationDelay = `${dayIndex * 0.05}s`;
        
        const dayMarker = document.createElement('div');
        dayMarker.className = 'day-marker';
        
        const dayHeader = document.createElement('div');
        dayHeader.className = 'day-header';
        
        const dayDate = document.createElement('span');
        dayDate.className = 'day-date';
        dayDate.textContent = dayEntry.date;
        
        const dayBadge = document.createElement('span');
        dayBadge.className = 'day-badge';
        const notesCount = dayEntry.items.length;
        dayBadge.textContent = `${notesCount} update${notesCount > 1 ? 's' : ''}`;
        
        dayHeader.appendChild(dayDate);
        dayHeader.appendChild(dayBadge);
        dayBlock.appendChild(dayMarker);
        dayBlock.appendChild(dayHeader);
        
        const dayItems = document.createElement('div');
        dayItems.className = 'day-items';
        
        dayEntry.items.forEach((item) => {
            const noteCard = document.createElement('article');
            noteCard.className = `note-card card-${item.type.toLowerCase()}`;
            if (selectedItem && selectedItem.text === item.text && selectedItem.date === dayEntry.date) {
                noteCard.classList.add('selected');
            }
            
            // Render card header
            const cardTop = document.createElement('div');
            cardTop.className = 'card-top';
            
            const badge = document.createElement('span');
            badge.className = `badge badge-${item.type.toLowerCase()}`;
            badge.textContent = item.type;
            
            const actionHint = document.createElement('span');
            actionHint.className = 'card-actions-hint';
            actionHint.innerHTML = '<i class="fa-brands fa-x-twitter"></i> Click to Tweet';
            
            cardTop.appendChild(badge);
            cardTop.appendChild(actionHint);
            
            // Render card body (main HTML content)
            const cardBody = document.createElement('div');
            cardBody.className = 'card-body';
            cardBody.innerHTML = item.html;
            
            noteCard.appendChild(cardTop);
            noteCard.appendChild(cardBody);
            
            // Click listener to select item and open composer drawer
            noteCard.addEventListener('click', (e) => {
                // Ignore clicks on links so users can navigate them naturally
                if (e.target.tagName === 'A') return;
                
                selectReleaseItem(item, dayEntry.date, dayEntry.link);
                
                // Visual selection state
                document.querySelectorAll('.note-card').forEach(card => card.classList.remove('selected'));
                noteCard.classList.add('selected');
            });
            
            dayItems.appendChild(noteCard);
        });
        
        dayBlock.appendChild(dayItems);
        elements.releasesList.appendChild(dayBlock);
    });
}

function filterData() {
    filteredReleases = [];
    
    allReleases.forEach(dayEntry => {
        const matchingItems = dayEntry.items.filter(item => {
            // Check Type filter
            if (activeTypeFilter !== 'all' && item.type.toLowerCase() !== activeTypeFilter.toLowerCase()) {
                return false;
            }
            
            // Check Search query
            if (searchQuery) {
                const searchLower = searchQuery.toLowerCase();
                const matchesText = item.text.toLowerCase().includes(searchLower);
                const matchesType = item.type.toLowerCase().includes(searchLower);
                const matchesDate = dayEntry.date.toLowerCase().includes(searchLower);
                return matchesText || matchesType || matchesDate;
            }
            
            return true;
        });
        
        if (matchingItems.length > 0) {
            filteredReleases.push({
                ...dayEntry,
                items: matchingItems
            });
        }
    });
}

function updateStats() {
    elements.statTotalReleases.textContent = allReleases.length;
    
    let totalItems = 0;
    let featuresCount = 0;
    let issuesCount = 0;
    
    allReleases.forEach(day => {
        day.items.forEach(item => {
            totalItems++;
            if (item.type.toLowerCase() === 'feature') featuresCount++;
            if (item.type.toLowerCase() === 'issue') issuesCount++;
        });
    });
    
    elements.statTotalItems.textContent = totalItems;
    elements.statFeatures.textContent = featuresCount;
    elements.statIssues.textContent = issuesCount;
}

// ----------------------------------------------------
// Tweet Selection & Composition
// ----------------------------------------------------

function selectReleaseItem(item, date, link) {
    selectedItem = {
        ...item,
        date: date,
        link: link
    };
    
    // Update preview details in drawer
    elements.previewNoteDate.textContent = date;
    elements.previewNoteType.textContent = item.type;
    elements.previewNoteType.className = `quote-badge badge-${item.type.toLowerCase()}`;
    elements.previewNoteText.textContent = item.text;
    
    // Set default composer template
    applyTemplate('feature');
    
    // Show Drawer
    elements.tweetDrawer.classList.add('active');
    elements.drawerOverlay.classList.add('active');
}

function applyTemplate(templateName) {
    if (!selectedItem) return;
    
    // Extract a clean short summary of the text (around 140 chars)
    let cleanText = selectedItem.text;
    // Strip trailing URL representation if present in the text field (e.g. "...text (url)")
    cleanText = cleanText.replace(/\s*\([^)]+docs\.cloud\.google\.com[^)]*\)/gi, '');
    cleanText = cleanText.replace(/\s*\([^)]+cloud\.google\.com[^)]*\)/gi, '');
    
    // Limit note details text length to fit in Tweet body
    const maxDescLength = 150;
    if (cleanText.length > maxDescLength) {
        cleanText = cleanText.substring(0, maxDescLength) + '...';
    }
    
    let tweetBody = '';
    
    if (templateName === 'feature') {
        // Spotlight template
        tweetBody = `🚀 Google BigQuery ${selectedItem.type} update (${selectedItem.date}):\n\n"${cleanText}"\n\n🔗 Details: ${selectedItem.link} #GoogleCloud #BigQuery`;
    } else if (templateName === 'simple') {
        // Direct / Simple template
        tweetBody = `New #BigQuery update: ${cleanText}\n\nRead more here: ${selectedItem.link}`;
    } else if (templateName === 'tech') {
        // Developer/Tech template
        tweetBody = `🛠️ #BigQuery Update: [${selectedItem.type.toUpperCase()}]\n\n📝 ${cleanText}\n\n👉 Docs: ${selectedItem.link} #GCP #DataAnalytics`;
    }
    
    elements.tweetTextarea.value = tweetBody;
    updateCharacterCount();
}

function updateCharacterCount() {
    const text = elements.tweetTextarea.value;
    const remaining = 280 - text.length;
    
    elements.characterCount.textContent = remaining;
    
    // Update styling depending on length
    if (remaining < 0) {
        elements.characterCount.className = 'count-number danger';
        elements.characterProgress.style.stroke = 'var(--color-issue)';
    } else if (remaining <= 30) {
        elements.characterCount.className = 'count-number warning';
        elements.characterProgress.style.stroke = 'var(--color-change)';
    } else {
        elements.characterCount.className = 'count-number';
        elements.characterProgress.style.stroke = 'var(--accent-primary)';
    }
    
    // Update SVG progress ring
    const percentage = Math.max(0, Math.min(100, (text.length / 280) * 100));
    const offset = RING_CIRCUMFERENCE - (percentage / 100) * RING_CIRCUMFERENCE;
    elements.characterProgress.style.strokeDashoffset = offset;
}

// ----------------------------------------------------
// UI Transitions / State Helpers
// ----------------------------------------------------

function showLoading() {
    elements.loadingSpinner.style.display = 'flex';
    elements.timelineContainer.style.display = 'none';
    elements.emptyState.style.display = 'none';
    elements.errorState.style.display = 'none';
    elements.refreshBtn.disabled = true;
    elements.refreshBtn.querySelector('.spinner-icon').classList.add('spinning');
}

function showTimeline() {
    elements.loadingSpinner.style.display = 'none';
    elements.timelineContainer.style.display = 'block';
    elements.emptyState.style.display = 'none';
    elements.errorState.style.display = 'none';
    elements.refreshBtn.disabled = false;
    elements.refreshBtn.querySelector('.spinner-icon').classList.remove('spinning');
}

function showEmpty() {
    elements.loadingSpinner.style.display = 'none';
    elements.timelineContainer.style.display = 'none';
    elements.emptyState.style.display = 'flex';
    elements.errorState.style.display = 'none';
    elements.refreshBtn.disabled = false;
    elements.refreshBtn.querySelector('.spinner-icon').classList.remove('spinning');
}

function showError(msg) {
    elements.errorMessage.textContent = msg || 'An error occurred while loading data.';
    elements.loadingSpinner.style.display = 'none';
    elements.timelineContainer.style.display = 'none';
    elements.emptyState.style.display = 'none';
    elements.errorState.style.display = 'flex';
    elements.refreshBtn.disabled = false;
    elements.refreshBtn.querySelector('.spinner-icon').classList.remove('spinning');
}

function showToast(message) {
    elements.toastMessage.textContent = message;
    elements.toast.classList.add('active');
    setTimeout(() => {
        elements.toast.classList.remove('active');
    }, 3000);
}

// ----------------------------------------------------
// Event Listeners Setup
// ----------------------------------------------------

function setupEventListeners() {
    // Refresh & Retry
    elements.refreshBtn.addEventListener('click', () => fetchReleases(true));
    elements.retryBtn.addEventListener('click', () => fetchReleases(true));
    elements.resetFiltersBtn.addEventListener('click', resetFilters);
    
    // Search inputs
    elements.searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        if (searchQuery) {
            elements.clearSearch.style.display = 'block';
        } else {
            elements.clearSearch.style.display = 'none';
        }
        renderDashboard();
    });
    
    elements.clearSearch.addEventListener('click', () => {
        elements.searchInput.value = '';
        searchQuery = '';
        elements.clearSearch.style.display = 'none';
        renderDashboard();
    });
    
    // Type Filters
    elements.typeFilters.addEventListener('click', (e) => {
        const filterButton = e.target.closest('.filter-tag');
        if (!filterButton) return;
        
        document.querySelectorAll('.filter-tag').forEach(btn => btn.classList.remove('active'));
        filterButton.classList.add('active');
        
        activeTypeFilter = filterButton.getAttribute('data-type');
        renderDashboard();
    });
    
    // Drawer Overlay & Close
    elements.closeDrawer.addEventListener('click', closeComposer);
    elements.drawerOverlay.addEventListener('click', closeComposer);
    
    // Template Tabs
    elements.templateSelector.addEventListener('click', (e) => {
        const tab = e.target.closest('.template-tab');
        if (!tab) return;
        
        document.querySelectorAll('.template-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        
        const templateName = tab.getAttribute('data-template');
        applyTemplate(templateName);
    });
    
    // Live Character Counter
    elements.tweetTextarea.addEventListener('input', updateCharacterCount);
    
    // Share Actions
    elements.copyTweetBtn.addEventListener('click', () => {
        const text = elements.tweetTextarea.value;
        navigator.clipboard.writeText(text)
            .then(() => showToast('Post copied to clipboard!'))
            .catch(err => {
                console.error('Clipboard error:', err);
                showToast('Failed to copy. Please select and copy manually.');
            });
    });
    
    elements.tweetIntentBtn.addEventListener('click', () => {
        const text = encodeURIComponent(elements.tweetTextarea.value);
        const url = `https://twitter.com/intent/tweet?text=${text}`;
        window.open(url, '_blank', 'noopener,noreferrer,width=550,height=420');
    });
    
    // Scroll handling
    window.addEventListener('scroll', handleScroll);
    elements.backToTop.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
}

function closeComposer() {
    elements.tweetDrawer.classList.remove('active');
    elements.drawerOverlay.classList.remove('active');
    selectedItem = null;
    document.querySelectorAll('.note-card').forEach(card => card.classList.remove('selected'));
}

function resetFilters() {
    elements.searchInput.value = '';
    searchQuery = '';
    elements.clearSearch.style.display = 'none';
    
    document.querySelectorAll('.filter-tag').forEach(btn => btn.classList.remove('active'));
    document.querySelector('.filter-tag[data-type="all"]').classList.add('active');
    activeTypeFilter = 'all';
    
    renderDashboard();
}

function handleScroll() {
    if (window.scrollY > 300) {
        elements.backToTop.classList.add('visible');
    } else {
        elements.backToTop.classList.remove('visible');
    }
}

// ----------------------------------------------------
// App Entry point
// ----------------------------------------------------

document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    fetchReleases();
});
