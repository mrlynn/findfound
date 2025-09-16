let searchBar;
let currentHighlightIndex = -1;
let highlightElements = [];
let floatingArrow;
let searchSettings = {
  caseSensitive: false,
  wholeWord: false,
  fuzzyMatch: false,
  autoScroll: true,
  highlightColor: "#ffff00"
};

// Global key handler
let isSearchBarVisible = false;

// IMPORTANT: Add this script to document as early as possible
function injectKeyInterceptor() {
  // Use a self-executing function to isolate variables
  const script = document.createElement('script');
  script.textContent = `
    (function() {
      // Override the browser's find function directly
      window.find = function() {
        // Dispatch a custom event instead of performing the default action
        document.dispatchEvent(new CustomEvent('customFindTriggered'));
        return false; // Prevent default find
      };
      
      // Intercept keyboard shortcuts at the document level with maximum priority
      document.addEventListener('keydown', function(e) {
        // Check for Cmd+F (Mac) or Ctrl+F (Windows/Linux)
        if ((e.metaKey || e.ctrlKey) && e.key === 'f') {
          console.log('[FindFound] Keyboard shortcut detected: Cmd+F/Ctrl+F');
          // Don't intercept in editable fields
          if (document.activeElement && 
              (document.activeElement.isContentEditable || 
               document.activeElement.tagName === 'INPUT' || 
               document.activeElement.tagName === 'TEXTAREA')) {
            return true; // Allow default in editable fields
          }
          
          // Prevent default and stop propagation
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          
          // Dispatch custom event for our extension to catch
          document.dispatchEvent(new CustomEvent('customFindTriggered'));
          return false;
        }
      }, true); // Use capturing phase for maximum priority
    })();
  `;
  
  // Add the script to the page
  (document.head || document.documentElement).appendChild(script);
  script.remove(); // Clean up
}

// Call this function immediately
injectKeyInterceptor();

// Listen for our custom find event
document.addEventListener('customFindTriggered', function() {
  console.log('[FindFound] Custom find event triggered');
  toggleSearchBar();
});

// Backup keyboard shortcut listener
document.addEventListener('keydown', function(e) {
  // Check for Cmd+F (Mac) or Ctrl+F (Windows/Linux)
  if ((e.metaKey || e.ctrlKey) && e.key === 'f') {
    console.log('[FindFound] Backup keyboard listener caught Cmd+F/Ctrl+F');
    // Don't intercept if the target is an editable element (except when already in our search)
    const isEditableTarget = (e.target.isContentEditable || 
                             e.target.tagName === 'INPUT' || 
                             e.target.tagName === 'TEXTAREA') &&
                             !e.target.closest('#custom-find-bar');
    
    if (!isEditableTarget) {
      e.preventDefault();  // Prevent the browser's default find action
      e.stopPropagation(); // Prevent other handlers from catching this
      toggleSearchBar();   // Show our custom search bar instead
    }
  }
  
  // Handle global Escape key to close search
  if (e.key === 'Escape' && isSearchBarVisible && !e.defaultPrevented) {
    toggleSearchBar();
    e.preventDefault();
  }
}, true); // Use capturing phase

// Handle messages from background script
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "toggleSearchBar") {
    toggleSearchBar();
  }
});

// Load settings from storage
function loadSettings() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ action: "getSettings" }, (response) => {
      if (response && response.settings) {
        searchSettings = response.settings;
      }
      resolve();
    });
  });
}

// Save current settings to storage
function saveSettings() {
  chrome.runtime.sendMessage({ 
    action: "saveSettings", 
    settings: searchSettings 
  });
}

async function toggleSearchBar() {
  if (searchBar) {
    searchBar.remove();
    searchBar = null;
    clearHighlights();
    removeFloatingArrow();
    isSearchBarVisible = false;
    return;
  }
  
  isSearchBarVisible = true;
  
  // Load settings before creating the search bar
  await loadSettings();
  
  searchBar = document.createElement("div");
  searchBar.id = "custom-find-bar";
  searchBar.innerHTML = `
    <div class="search-container">
      <div class="search-input-wrapper">
        <svg class="search-icon" viewBox="0 0 24 24" width="18" height="18">
          <path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>
        </svg>
        <input type="text" id="search-input" placeholder="Find in page...">
        <span id="match-count">0/0</span>
      </div>
      <div class="search-controls">
        <button id="prev-btn" title="Previous match (Shift+Enter)" class="nav-button">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6 1.41 1.41z"/>
          </svg>
        </button>
        <button id="next-btn" title="Next match (Enter)" class="nav-button">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="search-options">
      <label title="Case sensitive" class="option-label"><input type="checkbox" id="case-sensitive"><span>Aa</span></label>
      <label title="Whole word" class="option-label"><input type="checkbox" id="whole-word"><span>""</span></label>
      <label title="Fuzzy match" class="option-label"><input type="checkbox" id="fuzzy-match"><span>~</span></label>
      <label title="Auto-scroll" class="option-label"><input type="checkbox" id="auto-scroll" checked><span>⟳</span></label>
      <div class="color-picker-wrapper" title="Highlight color">
        <input type="color" id="highlight-color" value="${searchSettings.highlightColor}">
        <span class="color-icon">⬤</span>
      </div>
    </div>
    <div class="button-group">
      <button id="copy-matches" title="Copy all matches to clipboard" class="icon-button">
        <svg viewBox="0 0 24 24" width="16" height="16">
          <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>
        </svg>
      </button>
      <button id="settings-toggle" title="Toggle settings panel" class="icon-button">
        <svg viewBox="0 0 24 24" width="16" height="16">
          <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/>
        </svg>
      </button>
      <button id="close-btn" title="Close (Esc)" class="icon-button">
        <svg viewBox="0 0 24 24" width="16" height="16">
          <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
        </svg>
      </button>
    </div>
  `;
  document.body.appendChild(searchBar);

  const input = searchBar.querySelector("#search-input");
  const colorPicker = searchBar.querySelector("#highlight-color");
  const closeBtn = searchBar.querySelector("#close-btn");
  const prevBtn = searchBar.querySelector("#prev-btn");
  const nextBtn = searchBar.querySelector("#next-btn");
  const copyBtn = searchBar.querySelector("#copy-matches");
  const caseSensitiveCheck = searchBar.querySelector("#case-sensitive");
  const wholeWordCheck = searchBar.querySelector("#whole-word");
  const fuzzyMatchCheck = searchBar.querySelector("#fuzzy-match");
  const autoScrollCheck = searchBar.querySelector("#auto-scroll");
  const settingsToggle = searchBar.querySelector("#settings-toggle");
  const searchOptions = searchBar.querySelector(".search-options");

  // Set initial checkbox states
  caseSensitiveCheck.checked = searchSettings.caseSensitive;
  wholeWordCheck.checked = searchSettings.wholeWord;
  fuzzyMatchCheck.checked = searchSettings.fuzzyMatch;
  autoScrollCheck.checked = searchSettings.autoScroll;

  // Add event listeners for search and UI
  input.addEventListener("input", () => performSearch());
  colorPicker.addEventListener("input", () => performSearch());
  closeBtn.addEventListener("click", () => toggleSearchBar());
  prevBtn.addEventListener("click", () => navigateHighlight(-1));
  nextBtn.addEventListener("click", () => navigateHighlight(1));
  
  // Add event listeners for search options
  caseSensitiveCheck.addEventListener("change", () => {
    searchSettings.caseSensitive = caseSensitiveCheck.checked;
    saveSettings();
    performSearch();
  });
  
  wholeWordCheck.addEventListener("change", () => {
    searchSettings.wholeWord = wholeWordCheck.checked;
    saveSettings();
    performSearch();
  });
  
  fuzzyMatchCheck.addEventListener("change", () => {
    searchSettings.fuzzyMatch = fuzzyMatchCheck.checked;
    saveSettings();
    performSearch();
  });
  
  autoScrollCheck.addEventListener("change", () => {
    searchSettings.autoScroll = autoScrollCheck.checked;
    saveSettings();
  });
  
  colorPicker.addEventListener("change", () => {
    searchSettings.highlightColor = colorPicker.value;
    document.documentElement.style.setProperty('--highlight-color', colorPicker.value);
    const colorIcon = document.querySelector('.color-icon');
    if (colorIcon) colorIcon.style.color = colorPicker.value;
    saveSettings();
    performSearch();
  });
  
  // Initialize highlight color variable
  document.documentElement.style.setProperty('--highlight-color', searchSettings.highlightColor);
  const colorIcon = document.querySelector('.color-icon');
  if (colorIcon) colorIcon.style.color = searchSettings.highlightColor;

  // Handle keyboard shortcuts
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (e.shiftKey) {
        navigateHighlight(-1); // Shift+Enter for previous
      } else {
        navigateHighlight(1);  // Enter for next
      }
      e.preventDefault();
    }
    if (e.key === "Escape") {
      toggleSearchBar();
      e.preventDefault();
    }
    // Also intercept Cmd+F/Ctrl+F within the search bar
    if ((e.metaKey || e.ctrlKey) && e.key === "f") {
      e.preventDefault();
      // Just focus the input - we're already in the search bar
      input.focus();
      input.select();
    }
  });
  
  // Toggle settings panel visibility
  settingsToggle.addEventListener("click", () => {
    searchOptions.classList.toggle("visible");
    searchBar.classList.toggle("expanded");
    saveSettings();
  });
  
  // Add keyboard shortcuts for power users
  document.addEventListener("keydown", (e) => {
    // Don't interfere with typing in input fields
    if (e.target.tagName === "INPUT" && e.target.type === "text") return;
    
    // Shortcuts that work when search bar is visible
    if (searchBar) {
      // Ctrl+Alt+C: Toggle case sensitivity
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === "c") {
        caseSensitiveCheck.checked = !caseSensitiveCheck.checked;
        searchSettings.caseSensitive = caseSensitiveCheck.checked;
        saveSettings();
        performSearch();
        e.preventDefault();
      }
      
      // Ctrl+Alt+W: Toggle whole word
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === "w") {
        wholeWordCheck.checked = !wholeWordCheck.checked;
        searchSettings.wholeWord = wholeWordCheck.checked;
        saveSettings();
        performSearch();
        e.preventDefault();
      }
    }
  });

  // Initially hide search options
  searchOptions.classList.remove("visible");

  // Add animation class after a slight delay to trigger transitions
  setTimeout(() => {
    searchBar.classList.add("search-bar-visible");
    
    // Add a ripple effect when search bar appears
    const ripple = document.createElement('div');
    ripple.className = 'search-bar-ripple';
    searchBar.appendChild(ripple);
    
    // Remove ripple after animation completes
    setTimeout(() => {
      ripple.remove();
    }, 1000);
  }, 10);

  // Focus the input field automatically
  input.focus();

  // Add drag functionality to make the search bar movable
  makeSearchBarDraggable();
  
  // Copy matches to clipboard
  copyBtn.addEventListener("click", () => {
    if (highlightElements.length === 0) return;
    
    const matchTexts = highlightElements.map(el => el.textContent);
    const uniqueMatches = [...new Set(matchTexts)];
    
    navigator.clipboard.writeText(uniqueMatches.join('\n'))
      .then(() => {
        // Show a temporary success message
        const originalTitle = copyBtn.getAttribute("title");
        copyBtn.setAttribute("title", `${uniqueMatches.length} matches copied!`);
        copyBtn.classList.add("success");
        
        setTimeout(() => {
          copyBtn.setAttribute("title", originalTitle);
          copyBtn.classList.remove("success");
        }, 2000);
      })
      .catch(err => {
        console.error('Failed to copy matches: ', err);
      });
  });
}

function performSearch() {
  const term = searchBar.querySelector("#search-input").value;
  const color = searchBar.querySelector("#highlight-color").value;
  
  // Don't search if term is empty
  if (!term.trim()) {
    clearHighlights();
    return;
  }
  
  highlightText(term, color);
}

function highlightText(term, color) {
  clearHighlights();
  highlightElements = [];
  currentHighlightIndex = -1;
  
  if (!term) {
    updateMatchCount();
    return;
  }
  
  // Show a loading state for the match count
  const matchCountElement = searchBar.querySelector("#match-count");
  if (matchCountElement) {
    matchCountElement.textContent = "Searching...";
    matchCountElement.classList.add("searching");
  }
  
  // Add debug logging
  console.log(`[FindFound] Searching for: "${term}" with options:`, searchSettings);

  // Build regex based on search settings
  let flags = searchSettings.caseSensitive ? "g" : "gi";
  
  let searchPattern = term;
  
  // Escape special regex characters first if not in fuzzy mode
  if (!searchSettings.fuzzyMatch) {
    searchPattern = searchPattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  
  // Handle fuzzy matching (convert search to a looser pattern)
  if (searchSettings.fuzzyMatch) {
    searchPattern = searchPattern.split('').join('.*?');
  }
  
  // Handle whole word matching
  if (searchSettings.wholeWord) {
    searchPattern = `\\b${searchPattern}\\b`;
  }
  
  try {
    const regex = new RegExp(searchPattern, flags);
    console.log(`[FindFound] Regex pattern: ${regex}`);
    processWithRegex(regex, color);
  } catch (e) {
    console.error(`[FindFound] Invalid regex: ${e.message}`);
    const matchCountElement = searchBar.querySelector("#match-count");
    if (matchCountElement) {
      matchCountElement.textContent = "Invalid pattern";
      matchCountElement.classList.remove("searching");
    }
  }
}

function processWithRegex(regex, color) {
  const searchTerm = searchBar.querySelector("#search-input").value;
  console.log(`[FindFound] Starting search for "${searchTerm}" with regex: ${regex}`);
  
  // Track total matches for debugging
  let totalMatches = 0;
  
  // Direct search of page source for debugging
  const pageSource = document.documentElement.outerHTML;
  const sourceMatches = pageSource.match(new RegExp(regex.source, 'gi'));
  console.log(`[FindFound] Source search found ${sourceMatches?.length || 0} raw matches in page source`);
  if (sourceMatches?.length > 0) {
    console.log(`[FindFound] Sample matches in source: ${sourceMatches.slice(0, 3).join(', ')}`);
  }
  
  try {
    // Use a more aggressive approach to find all visible text
    console.log("[FindFound] Starting text search with enhanced detection");
    
    // Create a document fragment to store all text content for debugging
    let allTextContent = "";
    
    // Collect EVERYTHING in the DOM that might contain text
    const allTextElements = [];
    
    // Get all visible text on the page using multiple strategies
    function getVisibleText(node, depth = 0) {
      // Skip definitely hidden elements
      if (node.nodeType === Node.ELEMENT_NODE) {
        // Skip irrelevant elements
        if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'META', 'LINK'].includes(node.tagName)) {
          return;
        }
        
        try {
          const style = window.getComputedStyle(node);
          // Only skip if definitely hidden and has no text content
          if ((style.display === 'none' || style.visibility === 'hidden') && 
              !node.innerText?.trim()) {
            return;
          }
        } catch (e) {
          // Ignore style errors
        }
      }
      
      // Special handling for headings and important text elements
      if (node.nodeType === Node.ELEMENT_NODE && 
          ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TITLE', 'STRONG', 'B', 'EM', 'I'].includes(node.tagName)) {
        // For headings, process the entire element text in one go
        if (node.innerText?.trim()) {
          processSpecialElement(node);
          allTextContent += node.innerText + " ";
        }
        return; // Skip processing child nodes separately
      }
      
      // Process text nodes
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent?.trim()) {
          processTextNode(node);
          allTextContent += node.textContent + " ";
        }
        return;
      }
      
      // Process children
      if (node.childNodes) {
        for (let i = 0; i < node.childNodes.length; i++) {
          getVisibleText(node.childNodes[i], depth + 1);
        }
      }
    }
    
    // Special handling for element nodes like headings
    function processSpecialElement(element) {
      const elementText = element.innerText;
      if (!elementText) return;
      
      console.log(`[FindFound] Processing special element ${element.tagName}: "${elementText.slice(0, 30)}..."`);  
      
      // Create a temporary element to avoid modifying the original directly
      const tempElement = document.createElement('span');
      tempElement.textContent = elementText;
      document.body.appendChild(tempElement);
      
      // Process this element
      processTextNode(tempElement.firstChild);
      
      // Replace the original element content if matches were found
      if (highlightElements.length > 0 && 
          highlightElements[highlightElements.length-1].parentElement === tempElement) {
        while (element.firstChild) element.firstChild.remove();
        while (tempElement.firstChild) element.appendChild(tempElement.firstChild);
      }
      
      // Clean up
      tempElement.remove();
    }
    
    // Process an individual text node
    function processTextNode(node) {
      const nodeText = node.textContent;
      if (!nodeText) return;
      
      // Debug log for specific search text
      const searchInput = searchBar.querySelector("#search-input").value;
      if (nodeText.includes("MongoDB-RAG")) {
        console.log(`[FindFound] Found node with MongoDB-RAG: "${nodeText.slice(0, 50)}..."`);
        console.log(`[FindFound] Node parent: ${node.parentElement?.tagName || 'none'}`);
      }
      
      // Reset regex for each text node
      regex.lastIndex = 0;
      
      // For empty or very short text, skip further processing
      if (nodeText.trim().length < 2) return;
      
      // Check if this text contains our search term (preliminary check to save time)
      let mightContain = true; // Default to true
      
      if (searchInput && searchInput.trim() !== '') {
        // Always do case-insensitive preliminary check, no matter the user setting
        const nodeTextLower = nodeText.toLowerCase();
        const termLower = searchInput.toLowerCase();
        mightContain = nodeTextLower.includes(termLower);
        
        // Special case for MongoDB-RAG search
        if (termLower === "mongodb-rag" && nodeText.includes("MongoDB-RAG")) {
          console.log("[FindFound] Special case: MongoDB-RAG detected in node");
          mightContain = true;
        }
      }
      
      // Skip nodes that definitely don't contain the search text
      if (!mightContain && !searchSettings.fuzzyMatch) {
        return;
      }
      
      // Process matches
      const frag = document.createDocumentFragment();
      let lastIndex = 0;
      let match;
      let hasMatches = false;
      
      try {
        // Try string match first (more reliable for special characters)
        const directMatches = nodeText.match(new RegExp(regex.source, 'gi'));
        
        // If no matches using direct match, try original regex
        if (!directMatches) {
          regex.lastIndex = 0; // Reset regex
          
          // Final check: try a direct string includes for plaintext search
          if (searchInput && !searchSettings.wholeWord && !searchSettings.fuzzyMatch) {
            if (nodeText.toLowerCase().includes(searchInput.toLowerCase())) {
              console.log(`[FindFound] Found match via direct string inclusion: ${searchInput}`);
              // Simulate regex match result
              const index = nodeText.toLowerCase().indexOf(searchInput.toLowerCase());
              match = {
                0: nodeText.substr(index, searchInput.length),
                index: index
              };
              
              hasMatches = true;
              totalMatches++;
              
              // Add text before the match
              const before = nodeText.slice(lastIndex, match.index);
              if (before) frag.appendChild(document.createTextNode(before));

              // Create highlight span
              const span = document.createElement("span");
              span.className = "custom-highlight";
              span.style.backgroundColor = color;
              span.textContent = match[0];
              span.dataset.highlightIndex = highlightElements.length;
              highlightElements.push(span);
              frag.appendChild(span);

              lastIndex = match.index + match[0].length;
              
              console.log(`[FindFound] Direct match found: "${match[0]}" at position ${match.index}`);
            }
          }
          
          if (!hasMatches) return;
        } else {
          // Process matches using regex.exec to get positions
          while ((match = regex.exec(nodeText)) !== null) {
            hasMatches = true;
            totalMatches++;
            
            // Add text before the match
            const before = nodeText.slice(lastIndex, match.index);
            if (before) frag.appendChild(document.createTextNode(before));

            // Create highlight span
            const span = document.createElement("span");
            span.className = "custom-highlight";
            span.style.backgroundColor = color;
            span.textContent = match[0];
            span.dataset.highlightIndex = highlightElements.length;
            highlightElements.push(span);
            frag.appendChild(span);

            lastIndex = match.index + match[0].length;
            
            // Prevent infinite loops
            if (match.index === regex.lastIndex) {
              regex.lastIndex++;
            }
            
            console.log(`[FindFound] Match found: "${match[0]}" at position ${match.index}`);
          }
        }
        
        if (hasMatches) {
          const after = nodeText.slice(lastIndex);
          if (after) frag.appendChild(document.createTextNode(after));
          node.replaceWith(frag);
        }
      } catch (e) {
        console.error("[FindFound] Error processing node text:", e);
        console.error(e);
      }
    }
    
    // Start processing from the body
    getVisibleText(document.body);
    
    // FALLBACK METHOD - Aggressive text replacement approach
    function findAndHighlightAll(text, color) {
      console.log("[FindFound] Using aggressive fallback search method");
      if (!text || text.trim() === '') return;
      
      // Create a TreeWalker to find ALL text nodes
      const allNodes = [];
      const walker = document.createTreeWalker(
        document.body, 
        NodeFilter.SHOW_TEXT,
        null
      );

      // Collect all text nodes
      let node;
      while (node = walker.nextNode()) {
        if (node.textContent && node.textContent.trim() !== '') {
          allNodes.push(node);
        }
      }
      
      console.log(`[FindFound] Fallback method found ${allNodes.length} text nodes to check`);
      
      // Aggressively check every node with case insensitivity
      let foundMatches = 0;
      
      allNodes.forEach(node => {
        const nodeText = node.textContent;
        if (!nodeText) return;
        
        // Most permissive search - ignore case and special characters
        const nodeTextLower = nodeText.toLowerCase();
        const searchTextLower = text.toLowerCase();
        
        if (nodeTextLower.includes(searchTextLower)) {
          foundMatches++;
          console.log(`[FindFound] Fallback found match in: "${nodeText.slice(0, 30)}..."`);
          
          // Create replacement with highlight
          const frag = document.createDocumentFragment();
          let lastIndex = 0;
          let startIndex = -1;
          
          // Find all occurrences of the search text (case insensitive)
          while ((startIndex = nodeTextLower.indexOf(searchTextLower, lastIndex)) !== -1) {
            // Text before match
            if (startIndex > lastIndex) {
              frag.appendChild(document.createTextNode(nodeText.substring(lastIndex, startIndex)));
            }
            
            // Create highlight span for match
            const span = document.createElement("span");
            span.className = "custom-highlight";
            span.style.backgroundColor = color;
            span.textContent = nodeText.substring(startIndex, startIndex + text.length);
            span.dataset.highlightIndex = highlightElements.length;
            highlightElements.push(span);
            frag.appendChild(span);
            
            // Move past this match
            lastIndex = startIndex + text.length;
          }
          
          // Text after last match
          if (lastIndex < nodeText.length) {
            frag.appendChild(document.createTextNode(nodeText.substring(lastIndex)));
          }
          
          // Replace the original node
          if (frag.childNodes.length > 0) {
            try {
              node.replaceWith(frag);
            } catch (e) {
              console.error("[FindFound] Error replacing node in fallback method:", e);
            }
          }
        }
      });
      
      console.log(`[FindFound] Fallback method found ${foundMatches} nodes with matches, total highlights: ${highlightElements.length}`);
      
      // Update UI and navigate to first match if found
      if (highlightElements.length > 0) {
        navigateHighlight(1);
      } else {
        const matchCountElement = searchBar.querySelector("#match-count");
        if (matchCountElement) {
          matchCountElement.textContent = "No matches";
          matchCountElement.classList.remove("searching");
        }
      }
    }
    
    // Log what we found in the document (helps with debugging)
    console.log(`[FindFound] Text content sample: "${allTextContent.substring(0, 200)}..."`);
    console.log(`[FindFound] Found ${totalMatches} total matches in ${highlightElements.length} elements`);
    
    // If we found matches, navigate to the first one
    if (highlightElements.length > 0) {
      console.log(`[FindFound] Found matches, navigating to first match`);
      navigateHighlight(1);
    } else {
      console.log(`[FindFound] No matches found for "${searchTerm}" - trying fallback method...`); 
      
      // FALLBACK METHOD - this is a more aggressive approach that will find text
      // even in unusual DOM structures or stylized text
      const searchInput = searchBar.querySelector("#search-input").value;
      
      if (searchInput && searchInput.trim() !== '') {
        // Use innerHTML approach to find text
        const bodyHTML = document.body.innerHTML;
        
        // Case insensitive search using a simple but effective method
        let searchPattern = searchSettings.caseSensitive ? 
          searchInput : searchInput.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          
        if (searchSettings.wholeWord) {
          searchPattern = `\\b${searchPattern}\\b`;
        }
        
        const htmlRegex = new RegExp(searchPattern, searchSettings.caseSensitive ? 'g' : 'gi');
        const htmlMatches = bodyHTML.match(htmlRegex);
        
        console.log(`[FindFound] Fallback method found ${htmlMatches?.length || 0} potential matches`);
        
        if (htmlMatches && htmlMatches.length > 0) {
          // Use a more aggressive method to find and highlight text
          findAndHighlightAll(searchInput, color);
        } else {
          // Finally give up
          const matchCountElement = searchBar.querySelector("#match-count");
          if (matchCountElement) {
            matchCountElement.textContent = "No matches";
            matchCountElement.classList.remove("searching");
          }
        }
      } else {
        const matchCountElement = searchBar.querySelector("#match-count");
        if (matchCountElement) {
          matchCountElement.textContent = "No matches";
          matchCountElement.classList.remove("searching");
        }
      }
    }
  } catch (e) {
    console.error("[FindFound] Search error:", e);
  }
}

function clearHighlights() {
  try {
    const highlights = document.querySelectorAll(".custom-highlight");
    console.log(`[FindFound] Clearing ${highlights.length} highlights`);
    
    highlights.forEach((el) => {
      try {
        el.replaceWith(document.createTextNode(el.textContent));
      } catch (e) {
        console.error("[FindFound] Error replacing highlight:", e);
      }
    });
  } catch (e) {
    console.error("[FindFound] Error clearing highlights:", e);
  }
  
  highlightElements = [];
  currentHighlightIndex = -1;
  removeFloatingArrow();
  updateMatchCount();
}

function navigateHighlight(direction) {
  if (highlightElements.length === 0) return;
  
  // Remove current highlight styling
  if (currentHighlightIndex >= 0 && currentHighlightIndex < highlightElements.length) {
    highlightElements[currentHighlightIndex].classList.remove("current-highlight");
  }
  
  // Update index with wrapping
  currentHighlightIndex += direction;
  if (currentHighlightIndex < 0) currentHighlightIndex = highlightElements.length - 1;
  if (currentHighlightIndex >= highlightElements.length) currentHighlightIndex = 0;
  
  // Style the new current highlight
  const currentElement = highlightElements[currentHighlightIndex];
  if (!currentElement) {
    console.error("[FindFound] Invalid highlight index:", currentHighlightIndex, "Total:", highlightElements.length);
    return;
  }
  
  currentElement.classList.add("current-highlight");
  
  // Enhanced scrolling functionality - always enabled
  try {
    // First try to get the real position considering any scrollable parents
    const elementRect = currentElement.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    
    console.log(`[FindFound] Scrolling to match ${currentHighlightIndex + 1}/${highlightElements.length}`);
    console.log(`[FindFound] Element position: top=${elementRect.top}, bottom=${elementRect.bottom}, viewport height=${viewportHeight}`);
    
    // Check if element is fully visible in viewport with some margin
    const margin = 50; // 50px margin for better visibility
    const isVisible = (
      elementRect.top >= margin &&
      elementRect.bottom <= (viewportHeight - margin) &&
      elementRect.left >= 0 &&
      elementRect.right <= viewportWidth
    );
    
    // Always force scroll to make sure the element is centered properly
    console.log(`[FindFound] Element visible in viewport: ${isVisible}`);
    
    // Try all available scrolling methods in sequence for maximum compatibility
    
    // Find the closest scrollable parent
    let scrollableParent = findScrollableParent(currentElement);
    console.log(`[FindFound] Scrollable parent: ${scrollableParent ? scrollableParent.tagName : 'none'}`); 
    
    // Method 1: scrollIntoView with smooth behavior
    currentElement.scrollIntoView({
      behavior: "smooth",
      block: "center",
      inline: "nearest"
    });
    
    // Method 2: Try scrolling the closest scrollable parent
    if (scrollableParent && scrollableParent !== document.body && scrollableParent !== document.documentElement) {
      const parentRect = scrollableParent.getBoundingClientRect();
      const relativeTop = elementRect.top - parentRect.top;
      
      console.log(`[FindFound] Scrolling parent element: relativeTop=${relativeTop}`);
      
      scrollableParent.scrollBy({
        top: relativeTop - (parentRect.height / 2) + (elementRect.height / 2),
        behavior: 'smooth'
      });
    }
    
    // Method 3: Also try using window.scrollTo for more reliable scrolling
    setTimeout(() => {
      const updatedRect = currentElement.getBoundingClientRect();
      const scrollY = window.scrollY || window.pageYOffset;
      const targetY = scrollY + updatedRect.top - (viewportHeight / 2) + (updatedRect.height / 2);
      
      console.log(`[FindFound] Using window.scrollTo to: ${targetY}`);
      
      window.scrollTo({
        top: targetY,
        behavior: 'smooth'
      });
      
      // Flash the element to make it more noticeable after scrolling completes
      setTimeout(() => {
        flashHighlight(currentElement);
      }, 300);
    }, 50);
  } catch (e) {
    console.error("[FindFound] Error scrolling to element:", e);
    // Fallback to basic scrolling
    try {
      currentElement.scrollIntoView(true);
    } catch (err) {
      console.error("[FindFound] Fallback scrolling also failed:", err);
    }
  }
  
  // Update floating arrow position
  updateFloatingArrow(currentElement);
  
  updateMatchCount();
}

// Function to flash highlight to make it more noticeable
// Find the closest scrollable parent of an element
function findScrollableParent(element) {
  if (!element) return document.documentElement;
  
  const isScrollable = (el) => {
    const hasScrollableContent = el.scrollHeight > el.clientHeight;
    const overflowYStyle = window.getComputedStyle(el).overflowY;
    const isOverflowHidden = overflowYStyle.indexOf('hidden') !== -1;
    
    return hasScrollableContent && !isOverflowHidden;
  };
  
  let currentParent = element.parentElement;
  while (currentParent) {
    if (isScrollable(currentParent)) return currentParent;
    currentParent = currentParent.parentElement;
  }
  
  return document.documentElement; // Fallback to document if no scrollable parent found
}

function flashHighlight(element) {
  element.classList.add("flash-highlight");
  setTimeout(() => {
    element.classList.remove("flash-highlight");
  }, 1000);
}

function updateMatchCount() {
  const matchCountElement = searchBar.querySelector("#match-count");
  if (!matchCountElement) return;
  
  if (highlightElements.length === 0) {
    matchCountElement.textContent = "0/0";
    matchCountElement.classList.remove("has-matches");
    matchCountElement.classList.remove("searching");
    removeFloatingArrow();
    return;
  }
  
  matchCountElement.textContent = `${currentHighlightIndex + 1}/${highlightElements.length}`;
  matchCountElement.classList.add("has-matches");
  matchCountElement.classList.remove("searching");
  
  // Create floating arrow for the first match if it doesn't exist
  if (currentHighlightIndex >= 0 && !floatingArrow) {
    updateFloatingArrow(highlightElements[currentHighlightIndex]);
  }
}

// Make the search bar draggable
// Create and position the floating arrow pointing to current highlight
function createFloatingArrow() {
  // Remove existing arrow if any
  removeFloatingArrow();
  
  // Create new arrow element
  floatingArrow = document.createElement('div');
  floatingArrow.className = 'floating-highlight-arrow arrow-left';
  floatingArrow.innerHTML = `
    <div class="arrow-pointer"></div>
    <div class="arrow-body">${currentHighlightIndex + 1}/${highlightElements.length}</div>
  `;
  
  // Add to document
  document.body.appendChild(floatingArrow);
  
  // Add event listener to make arrow clickable to navigate to next match
  floatingArrow.addEventListener('click', () => navigateHighlight(1));
  
  // Handle window resize
  window.addEventListener('resize', debounce(() => {
    if (currentHighlightIndex >= 0 && highlightElements[currentHighlightIndex]) {
      updateFloatingArrow(highlightElements[currentHighlightIndex]);
    }
  }, 100));
  
  // Handle scroll events to reposition arrow
  window.addEventListener('scroll', debounce(() => {
    if (currentHighlightIndex >= 0 && highlightElements[currentHighlightIndex]) {
      updateFloatingArrow(highlightElements[currentHighlightIndex]);
    }
  }, 100));
  
  return floatingArrow;
}

// Helper function to prevent too many calls to heavy functions
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Update arrow position to point to the current highlight
function updateFloatingArrow(highlightElement) {
  if (!highlightElement) return;
  
  let arrow;
  if (!floatingArrow) {
    arrow = createFloatingArrow();
  } else {
    arrow = floatingArrow;
    // Update count display in arrow
    const arrowBody = arrow.querySelector('.arrow-body');
    if (arrowBody) {
      arrowBody.textContent = `${currentHighlightIndex + 1}/${highlightElements.length}`;
    }
  }
  
  // Get position and dimensions of the highlighted element
  const rect = highlightElement.getBoundingClientRect();
  const scrollX = window.scrollX || window.pageXOffset;
  const scrollY = window.scrollY || window.pageYOffset;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  
  // Check if element is visible in viewport before positioning
  const isInViewport = (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <= viewportHeight &&
    rect.right <= viewportWidth
  );
  
  // Calculate arrow position based on where the highlight is in the viewport
  // Try to position arrow where it's most visible
  let arrowLeft, arrowTop;
  const arrowSize = 50; // Approximate width of the arrow
  
  // First, decide left/right positioning
  if (rect.right + arrowSize > viewportWidth) {
    // Not enough space on the right, place arrow on the left
    arrowLeft = Math.max(5, rect.left + scrollX - arrowSize - 10);
    // Flip the arrow to point right
    if (arrow.classList.contains('arrow-left')) {
      arrow.classList.remove('arrow-left');
    }
    arrow.classList.add('arrow-right');
  } else {
    // Place arrow on the right
    arrowLeft = rect.right + scrollX + 10; // 10px spacing from the highlight
    // Flip the arrow to point left
    if (arrow.classList.contains('arrow-right')) {
      arrow.classList.remove('arrow-right');
    }
    arrow.classList.add('arrow-left');
  }
  
  // Then, decide top/bottom positioning
  if (rect.top < 40) { // If highlight is near the top
    arrowTop = rect.bottom + scrollY + 5; // Place arrow below
  } else {
    arrowTop = Math.max(5, rect.top + scrollY - 20); // Place arrow above
  }
  
  // Apply position
  arrow.style.left = `${arrowLeft}px`;
  arrow.style.top = `${arrowTop}px`;
  
  // Make arrow visible
  arrow.classList.add('visible');
  
  // Add a pulse animation to make it more noticeable
  arrow.classList.add('pulse');
  setTimeout(() => {
    arrow.classList.remove('pulse');
  }, 1000);
}

// Remove the floating arrow
function removeFloatingArrow() {
  if (floatingArrow) {
    floatingArrow.remove();
    floatingArrow = null;
  }
}

function makeSearchBarDraggable() {
  let isDragging = false;
  let offsetX, offsetY;

  // Only make the top part of the bar draggable
  const dragHandle = searchBar.querySelector(".search-container");
  
  dragHandle.addEventListener("mousedown", (e) => {
    // Prevent dragging when clicking on inputs or buttons
    if (e.target.tagName === "INPUT" || e.target.tagName === "BUTTON") return;
    
    isDragging = true;
    searchBar.classList.add("dragging");
    
    const rect = searchBar.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    
    e.preventDefault();
  });

  document.addEventListener("mousemove", (e) => {
    if (!isDragging) return;
    
    const x = e.clientX - offsetX;
    const y = e.clientY - offsetY;
    
    // Keep the bar within the viewport
    const maxX = window.innerWidth - searchBar.offsetWidth;
    const maxY = window.innerHeight - searchBar.offsetHeight;
    
    const boundedX = Math.min(Math.max(0, x), maxX);
    const boundedY = Math.min(Math.max(0, y), maxY);
    
    searchBar.style.left = boundedX + "px";
    searchBar.style.top = boundedY + "px";
    searchBar.style.right = "auto";
  });

  document.addEventListener("mouseup", () => {
    if (isDragging) {
      isDragging = false;
      searchBar.classList.remove("dragging");
    }
  });
}