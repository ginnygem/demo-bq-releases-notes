/* -------------------------------------------------------------
   BigQuery Release Notes Explorer JS Controller
   Features:
   - Fetches and parses RSS/Atom feed entries via Python API.
   - Splits daily content into granular, typed updates.
   - Live text search and category-badge filtering.
   - X/Twitter Composer Modal with character counting (matching X URL shortening rules).
   - Micro-animations, skeleton loaders, and light/dark theme toggle.
   ------------------------------------------------------------- */

document.addEventListener("DOMContentLoaded", () => {
  // --- DOM Elements ---
  const themeToggle = document.getElementById("theme-toggle");
  const refreshBtn = document.getElementById("refresh-btn");
  const searchInput = document.getElementById("search-input");
  const searchClearBtn = document.getElementById("search-clear-btn");
  const filterChips = document.querySelectorAll(".filter-chip");
  
  const notesTimeline = document.getElementById("notes-timeline");
  const loadingState = document.getElementById("loading-state");
  const errorState = document.getElementById("error-state");
  const errorMessage = document.getElementById("error-message");
  const retryBtn = document.getElementById("retry-btn");
  const emptyState = document.getElementById("empty-state");
  
  // Modal Elements
  const tweetDialog = document.getElementById("tweet-dialog");
  const closeModalBtn = document.getElementById("close-modal-btn");
  const snippetDate = document.getElementById("snippet-date");
  const snippetType = document.getElementById("snippet-type");
  const snippetText = document.getElementById("snippet-text");
  const tweetTextarea = document.getElementById("tweet-textarea");
  const charCountText = document.getElementById("char-count-text");
  const progressRingBar = document.getElementById("progress-ring-bar");
  const postBtn = document.getElementById("post-btn");

  // --- Data Store ---
  let notesData = [];      // Raw feed entries from server
  let updatesFeed = [];    // Granular updates parsed from entries HTML
  let activeFilter = "all";
  let searchQuery = "";
  let selectedUpdate = null;

  // --- Theme Controller ---
  const applyTheme = (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelector('meta[name="color-scheme"]').content = theme;
    localStorage.setItem("color-scheme", theme);
  };

  themeToggle.addEventListener("click", () => {
    const currentTheme = document.documentElement.getAttribute("data-theme") || "dark";
    const newTheme = currentTheme === "dark" ? "light" : "dark";
    applyTheme(newTheme);
  });

  // --- Fetch & Parse Feed ---
  const fetchNotes = async () => {
    // Show loading state, hide other content states
    loadingState.hidden = false;
    notesTimeline.hidden = true;
    errorState.hidden = true;
    emptyState.hidden = true;
    refreshBtn.classList.add("refreshing");
    refreshBtn.disabled = true;

    try {
      const response = await fetch("/api/notes");
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const result = await response.json();
      
      if (result.status === "success") {
        notesData = result.data;
        processNotes(notesData);
        renderFeed();
      } else {
        throw new Error(result.message || "Failed to retrieve data.");
      }
    } catch (error) {
      console.error("Fetch Error:", error);
      errorMessage.textContent = error.message || "Could not connect to the release notes service.";
      errorState.hidden = false;
      notesTimeline.hidden = true;
    } finally {
      loadingState.hidden = true;
      refreshBtn.classList.remove("refreshing");
      refreshBtn.disabled = false;
    }
  };

  // Convert raw daily entries with HTML lists into individual, typed updates
  const processNotes = (entries) => {
    updatesFeed = [];
    const domParser = new DOMParser();

    entries.forEach((entry, entryIndex) => {
      if (!entry.content) return;

      const doc = domParser.parseFromString(entry.content, "text/html");
      const children = Array.from(doc.body.children);
      
      let currentType = "Other";
      let currentElements = [];
      let updateCounter = 0;

      // Group sibling DOM nodes under H3 headers (Feature, Changed, Deprecated, etc.)
      children.forEach((child) => {
        const isHeader = child.tagName === "H3" || child.tagName === "H4";
        
        if (isHeader) {
          // Save previous section before starting new one
          if (currentElements.length > 0) {
            addUpdateItem(entry, entryIndex, updateCounter++, currentType, currentElements);
          }
          currentType = child.innerText.trim();
          currentElements = [];
        } else {
          currentElements.push(child);
        }
      });

      // Handle the remaining elements at the end
      if (currentElements.length > 0) {
        addUpdateItem(entry, entryIndex, updateCounter++, currentType, currentElements);
      }
    });
  };

  const addUpdateItem = (entry, entryIndex, index, type, elements) => {
    // Generate clean HTML
    const htmlContent = elements.map(el => el.outerHTML).join("\n");
    
    // Extract plain text for search and sharing
    const textContent = elements.map(el => el.innerText.trim()).join(" ").replace(/\s+/g, " ");

    // Determine normalized type category for badges & filtering
    const lowerType = type.toLowerCase();
    let category = "other";
    if (lowerType.includes("feature")) category = "feature";
    else if (lowerType.includes("change")) category = "changed";
    else if (lowerType.includes("deprecat")) category = "deprecated";

    updatesFeed.push({
      id: `up-${entryIndex}-${index}`,
      date: entry.date,
      updated: entry.updated,
      link: entry.link,
      type: type,          // Display heading (e.g. "Feature", "Changed")
      category: category,  // Normalized string ("feature", "changed", "deprecated", "other")
      html: htmlContent,
      plainText: textContent
    });
  };

  // --- Filter and Search logic ---
  const renderFeed = () => {
    notesTimeline.innerHTML = "";
    
    // Count matches for categories
    const counts = { all: 0, feature: 0, changed: 0, deprecated: 0, other: 0 };
    
    // Perform search & type filtering
    const filteredUpdates = updatesFeed.filter(update => {
      // Categorize in counts
      counts.all++;
      counts[update.category]++;
      
      const matchesFilter = activeFilter === "all" || update.category === activeFilter;
      
      const query = searchQuery.toLowerCase();
      const matchesSearch = !searchQuery || 
                            update.plainText.toLowerCase().includes(query) ||
                            update.date.toLowerCase().includes(query) ||
                            update.type.toLowerCase().includes(query);

      return matchesFilter && matchesSearch;
    });

    // Update Filter counts UI
    document.getElementById("count-all").textContent = counts.all;
    document.getElementById("count-feature").textContent = counts.feature;
    document.getElementById("count-changed").textContent = counts.changed;
    document.getElementById("count-deprecated").textContent = counts.deprecated;
    document.getElementById("count-other").textContent = counts.other;

    if (filteredUpdates.length === 0) {
      emptyState.hidden = false;
      notesTimeline.hidden = true;
      return;
    }

    emptyState.hidden = true;
    notesTimeline.hidden = false;

    // Render cards
    filteredUpdates.forEach(update => {
      const card = createCardElement(update);
      notesTimeline.appendChild(card);
    });
  };

  const createCardElement = (update) => {
    const cardEl = document.createElement("article");
    cardEl.className = "release-card";
    
    // Determine appropriate icons/classes for categories
    const categoryClass = `badge-${update.category}`;
    let iconPath = '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>'; // Info icon (default)
    
    if (update.category === "feature") {
      iconPath = '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H7c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.04-.42 1.99-1.07 2.75z"/>'; // Feature help
    } else if (update.category === "changed") {
      iconPath = '<path d="M19 8l-4 4h3c0 3.31-2.69 6-6 6-1.01 0-1.97-.25-2.8-.7l-1.46 1.46C8.97 19.54 10.43 20 12 20c4.42 0 8-3.58 8-8h3l-4-4zM6 12c0-3.31 2.69-6 6-6 1.01 0 1.97.25 2.8.7l1.46-1.46C15.03 4.46 13.57 4 12 4c-4.42 0-8 3.58-8 8H1l4 4 4-4H6z"/>'; // Sync/Changed icon
    } else if (update.category === "deprecated") {
      iconPath = '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>'; // Warn icon
    }

    cardEl.innerHTML = `
      <div class="timeline-dot" aria-hidden="true">
        <svg class="timeline-dot-svg" viewBox="0 0 24 24" fill="currentColor">
          ${iconPath}
        </svg>
      </div>
      <div class="card-content">
        <header class="card-header">
          <span class="date-text">${update.date}</span>
          <span class="badge ${categoryClass}">${update.type}</span>
        </header>
        <div class="card-body">
          ${update.html}
        </div>
        <footer class="card-actions">
          <button class="btn-tweet" data-id="${update.id}">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
            </svg>
            <span>Tweet Update</span>
          </button>
        </footer>
      </div>
    `;

    // Event listener for sharing on X
    cardEl.querySelector(".btn-tweet").addEventListener("click", (e) => {
      const updateId = e.currentTarget.getAttribute("data-id");
      openTweetComposer(updateId);
    });

    return cardEl;
  };

  // --- X/Twitter Composer Dialog Handler ---
  const openTweetComposer = (updateId) => {
    selectedUpdate = updatesFeed.find(u => u.id === updateId);
    if (!selectedUpdate) return;

    snippetDate.textContent = selectedUpdate.date;
    snippetType.className = `badge badge-${selectedUpdate.category}`;
    snippetType.textContent = selectedUpdate.type;
    snippetText.textContent = selectedUpdate.plainText;

    // Compose optimized initial tweet text
    const prefix = `BigQuery Update (${selectedUpdate.date}) [${selectedUpdate.type}]: `;
    const hashtags = ` #BigQuery #GoogleCloud`;
    
    // Base URL of the update
    const url = selectedUpdate.link || "https://cloud.google.com/bigquery";
    
    // Standard Twitter url shorthand cost is 23 characters
    const urlLength = 23;
    const reservedCost = prefix.length + urlLength + hashtags.length + 2; // Spaces included
    const maxTextLength = 280 - reservedCost;

    let textSnippet = selectedUpdate.plainText;
    if (textSnippet.length > maxTextLength) {
      textSnippet = textSnippet.substring(0, maxTextLength - 3) + "...";
    }

    tweetTextarea.value = `${prefix}${textSnippet}\n\n${url}${hashtags}`;
    
    updateCharCounter();
    tweetDialog.showModal();
  };

  // Precisely count tweet length complying with X/Twitter URL shortening rules
  const getTweetLength = (text) => {
    const urlRegex = /https?:\/\/[^\s]+/g;
    const urls = text.match(urlRegex) || [];
    
    const plainTextWithoutUrls = text.replace(urlRegex, "");
    
    // Any URL counts as 23 characters on X
    const urlCost = urls.length * 23;
    return plainTextWithoutUrls.length + urlCost;
  };

  const updateCharCounter = () => {
    const text = tweetTextarea.value;
    const tweetLength = getTweetLength(text);
    const remaining = 280 - tweetLength;

    charCountText.textContent = remaining;
    
    // Update SVG Progress Ring
    const radius = 10;
    const circumference = 2 * Math.PI * radius; // 62.83
    
    // Cap percentage [0, 100]
    const percent = Math.min(100, Math.max(0, (tweetLength / 280) * 100));
    const offset = circumference - (percent / 100) * circumference;
    progressRingBar.style.strokeDashoffset = offset;

    // Visual Warn State
    const counterContainer = document.querySelector(".char-counter");
    if (remaining < 0) {
      counterContainer.className = "char-counter danger";
      progressRingBar.style.stroke = "var(--badge-dep-txt)"; // Red
      postBtn.disabled = true;
    } else if (remaining <= 20) {
      counterContainer.className = "char-counter warning";
      progressRingBar.style.stroke = "oklch(75% 0.17 76)"; // Orange
      postBtn.disabled = false;
    } else {
      counterContainer.className = "char-counter";
      progressRingBar.style.stroke = "var(--color-accent-gcp)"; // GCP Blue
      postBtn.disabled = false;
    }
  };

  tweetTextarea.addEventListener("input", updateCharCounter);

  closeModalBtn.addEventListener("click", () => {
    tweetDialog.close();
  });

  // Light dismiss: Close modal if clicking outside dialog-content container
  tweetDialog.addEventListener("click", (e) => {
    const dialogDimensions = tweetDialog.getBoundingClientRect();
    if (
      e.clientX < dialogDimensions.left ||
      e.clientX > dialogDimensions.right ||
      e.clientY < dialogDimensions.top ||
      e.clientY > dialogDimensions.bottom
    ) {
      tweetDialog.close();
    }
  });

  // Trigger Twitter / X Intent Share
  postBtn.addEventListener("click", () => {
    const text = tweetTextarea.value;
    const shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(shareUrl, "_blank", "noopener,noreferrer");
    tweetDialog.close();
  });

  // --- Header Actions ---
  refreshBtn.addEventListener("click", fetchNotes);
  retryBtn.addEventListener("click", fetchNotes);

  // --- Search Bar Input Handlers ---
  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    searchClearBtn.hidden = searchQuery.length === 0;
    renderFeed();
  });

  searchClearBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    searchClearBtn.hidden = true;
    renderFeed();
    searchInput.focus();
  });

  // --- Category Badges Filter Handlers ---
  filterChips.forEach(chip => {
    chip.addEventListener("click", (e) => {
      filterChips.forEach(c => c.classList.remove("active"));
      
      const target = e.currentTarget;
      target.classList.add("active");
      
      activeFilter = target.getAttribute("data-filter");
      renderFeed();
    });
  });

  // --- Initial Boot ---
  fetchNotes();
});
