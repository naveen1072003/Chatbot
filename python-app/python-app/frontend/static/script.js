// ===== Chat History Management =====
const STORAGE_KEY = 'chatbot_history';

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

function getSavedChats() {
    try {
        const data = localStorage.getItem(STORAGE_KEY);
        return data ? JSON.parse(data) : [];
    } catch {
        return [];
    }
}

function saveChatsToStorage(chats) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
    } catch (e) {
        console.warn('Failed to save chat history:', e);
    }
}

function saveCurrentChat() {
    if (conversationHistory.length <= 1) return;

    const chats = getSavedChats();
    const existingIndex = chats.findIndex(c => c.id === currentChatId);

    const chatData = {
        id: currentChatId,
        title: getChatTitle(),
        messages: conversationHistory,
        updatedAt: new Date().toISOString()
    };

    if (existingIndex >= 0) {
        chats[existingIndex] = chatData;
    } else {
        chats.unshift(chatData);
    }

    saveChatsToStorage(chats);
    renderChatHistory();
}

function getChatTitle() {
    const firstUserMsg = conversationHistory.find(m => m.role === 'user');
    if (firstUserMsg) {
        const title = firstUserMsg.content.replace(/\[.*?\]/g, '').trim();
        return title.length > 40 ? title.substring(0, 40) + '...' : title || 'New Chat';
    }
    return 'New Chat';
}

function deleteChat(chatId) {
    let chats = getSavedChats();
    chats = chats.filter(c => c.id !== chatId);
    saveChatsToStorage(chats);

    if (chatId === currentChatId) {
        startNewChat();
    }
    renderChatHistory();
}

function loadChat(chatId) {
    const chats = getSavedChats();
    const chat = chats.find(c => c.id === chatId);
    if (!chat) return;

    currentChatId = chat.id;
    conversationHistory.length = 0;
    conversationHistory.push(...chat.messages);

    // Re-render messages
    const messagesContainer = document.getElementById('chatMessages');
    messagesContainer.innerHTML = '';

    // Hide welcome screen and show messages
    conversationHistory.forEach(msg => {
        appendMessageToUI(msg.role, msg.content, false);
    });

    renderChatHistory();
    scrollToBottom();
}

function startNewChat() {
    currentChatId = generateId();
    conversationHistory.length = 0;
    conversationHistory.push({
        role: "assistant",
        content: "Hello! I'm an AI assistant. How can I help you today?"
    });

    const messagesContainer = document.getElementById('chatMessages');
    messagesContainer.innerHTML = `
        <div class="welcome-screen" id="welcomeScreen">
            <div class="welcome-icon">
                <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 8V4H8"/>
                    <rect width="16" height="12" x="4" y="8" rx="2"/>
                    <path d="M2 14h2"/>
                    <path d="M20 14h2"/>
                    <path d="M15 13v2"/>
                    <path d="M9 13v2"/>
                </svg>
            </div>
            <h1>How can I help you today?</h1>
        </div>
    `;

    renderChatHistory();
}

function renderChatHistory() {
    const chats = getSavedChats();
    const sidebarChats = document.getElementById('sidebarChats');

    if (chats.length === 0) {
        sidebarChats.innerHTML = `
            <div class="sidebar-empty">
                <p>No conversations yet.<br>Start a new chat!</p>
            </div>
        `;
        return;
    }

    // Group by date
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 7);

    let html = '';
    let currentGroup = '';

    chats.forEach(chat => {
        const chatDate = new Date(chat.updatedAt);
        let group = '';

        if (chatDate.toDateString() === today.toDateString()) {
            group = 'Today';
        } else if (chatDate.toDateString() === yesterday.toDateString()) {
            group = 'Yesterday';
        } else if (chatDate > weekAgo) {
            group = 'Previous 7 days';
        } else {
            group = 'Older';
        }

        if (group !== currentGroup) {
            currentGroup = group;
            html += `<div class="chat-date-group">${group}</div>`;
        }

        const isActive = chat.id === currentChatId;
        html += `
            <div class="chat-history-item ${isActive ? 'active' : ''}" data-chat-id="${chat.id}">
                <span class="chat-title">${escapeHtml(chat.title)}</span>
                <button class="chat-delete" data-delete-id="${chat.id}" title="Delete">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="3 6 5 6 21 6"/>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                    </svg>
                </button>
            </div>
        `;
    });

    sidebarChats.innerHTML = html;

    // Add event listeners
    sidebarChats.querySelectorAll('.chat-history-item').forEach(item => {
        item.addEventListener('click', (e) => {
            if (e.target.closest('.chat-delete')) return;
            loadChat(item.dataset.chatId);
        });
    });

    sidebarChats.querySelectorAll('.chat-delete').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            deleteChat(btn.dataset.deleteId);
        });
    });
}

// ===== Chat State =====
let currentChatId = generateId();
const conversationHistory = [
    { role: "assistant", content: "Hello! I'm an AI assistant. How can I help you today?" }
];

let attachedFiles = [];

// ===== DOM Elements =====
const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const messageInput = document.getElementById('messageInput');
const sendButton = document.getElementById('sendButton');
const attachButton = document.getElementById('attachButton');
const fileInput = document.getElementById('fileInput');
const filePreview = document.getElementById('filePreview');
const modelSelect = document.getElementById('modelSelect');
const sidebar = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebarToggle');
const newChatBtn = document.getElementById('newChatBtn');

// ===== Sidebar =====
sidebarToggle.addEventListener('click', () => {
    sidebar.classList.toggle('collapsed');
    localStorage.setItem('sidebar_collapsed', sidebar.classList.contains('collapsed'));
});

if (localStorage.getItem('sidebar_collapsed') === 'true') {
    sidebar.classList.add('collapsed');
}

newChatBtn.addEventListener('click', () => {
    startNewChat();
});

// ===== Initialize =====
renderChatHistory();

// ===== Input handling =====
messageInput.addEventListener('input', function() {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 200) + 'px';
    sendButton.disabled = !this.value.trim() && attachedFiles.length === 0;
});

messageInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (this.value.trim() || attachedFiles.length > 0) {
            chatForm.dispatchEvent(new Event('submit'));
        }
    }
});

// ===== File handling =====
attachButton.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', function(e) {
    const files = Array.from(e.target.files);
    files.forEach(file => {
        if (!attachedFiles.find(f => f.name === file.name && f.size === file.size)) {
            attachedFiles.push(file);
        }
    });
    updateFilePreview();
    fileInput.value = '';
    sendButton.disabled = !messageInput.value.trim() && attachedFiles.length === 0;
});

function updateFilePreview() {
    if (attachedFiles.length === 0) {
        filePreview.classList.add('hidden');
        filePreview.innerHTML = '';
        return;
    }

    filePreview.classList.remove('hidden');
    filePreview.innerHTML = '';

    attachedFiles.forEach((file, index) => {
        const item = document.createElement('div');
        item.className = 'file-preview-item';

        if (file.type.startsWith('image/')) {
            const img = document.createElement('img');
            img.className = 'file-thumb';
            img.src = URL.createObjectURL(file);
            item.appendChild(img);
        } else {
            const icon = document.createElement('span');
            icon.className = 'file-icon';
            icon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
            </svg>`;
            item.appendChild(icon);
        }

        const name = document.createElement('span');
        name.className = 'file-name';
        name.textContent = file.name;
        item.appendChild(name);

        const removeBtn = document.createElement('button');
        removeBtn.className = 'file-remove';
        removeBtn.innerHTML = '×';
        removeBtn.onclick = () => {
            attachedFiles.splice(index, 1);
            updateFilePreview();
            sendButton.disabled = !messageInput.value.trim() && attachedFiles.length === 0;
        };
        item.appendChild(removeBtn);

        filePreview.appendChild(item);
    });
}

// ===== Form Submit =====
chatForm.addEventListener('submit', async function(e) {
    e.preventDefault();

    const message = messageInput.value.trim();
    if (!message && attachedFiles.length === 0) return;

    // Remove welcome screen if present
    const welcomeScreen = document.getElementById('welcomeScreen');
    if (welcomeScreen) welcomeScreen.remove();

    // Clear input
    messageInput.value = '';
    messageInput.style.height = 'auto';
    sendButton.disabled = true;

    // Capture files
    const currentFiles = [...attachedFiles];
    attachedFiles = [];
    updateFilePreview();

    // Show user message
    appendMessageToUI('user', message, true, currentFiles);

    // Build content
    let fullMessageContent = message;

    // Disable input
    setInputDisabled(true);

    // Show typing
    const typingEl = showTypingIndicator();

    try {
        let extractedTexts = [];

        for (const file of currentFiles) {
            if (file.type.startsWith('image/')) {
                const formData = new FormData();
                formData.append('file', file);

                const ocrResponse = await fetch('/api/extract-text', {
                    method: 'POST',
                    body: formData
                });

                if (ocrResponse.ok) {
                    const ocrData = await ocrResponse.json();
                    if (ocrData.full_text) {
                        extractedTexts.push(`[Text extracted from image "${file.name}"]: ${ocrData.full_text}`);
                    } else {
                        extractedTexts.push(`[Image "${file.name}" uploaded - no text detected]`);
                    }
                } else {
                    extractedTexts.push(`[Image "${file.name}" uploaded]`);
                }
            } else {
                try {
                    const text = await file.text();
                    if (text.length > 5000) {
                        extractedTexts.push(`[File "${file.name}" content (truncated)]:\n${text.substring(0, 5000)}...`);
                    } else {
                        extractedTexts.push(`[File "${file.name}" content]:\n${text}`);
                    }
                } catch {
                    extractedTexts.push(`[File "${file.name}" attached - binary file]`);
                }
            }
        }

        if (extractedTexts.length > 0) {
            fullMessageContent = extractedTexts.join('\n\n') + (message ? '\n\n' + message : '\n\nPlease analyze the above content.');
        }

        conversationHistory.push({ role: "user", content: fullMessageContent });
        saveCurrentChat();

        const selectedModel = modelSelect.value === 'auto' ? null : modelSelect.value;

        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                messages: conversationHistory,
                model: selectedModel
            })
        });

        if (!response.ok) throw new Error(`Server error: ${response.status}`);

        const data = await response.json();

        typingEl.remove();

        appendMessageToUI('assistant', data.content, true, [], data.model_name, false, data.sources || []);

        conversationHistory.push({ role: "assistant", content: data.content });
        saveCurrentChat();

    } catch (error) {
        typingEl.remove();
        appendMessageToUI('assistant', `Sorry, I encountered an error: ${error.message}. Please try again.`, true, [], '', true);
    }

    setInputDisabled(false);
    messageInput.focus();
});

// ===== UI Functions =====
function appendMessageToUI(role, content, animate = true, files = [], modelName = '', isError = false, sources = []) {
    const row = document.createElement('div');
    row.className = `message-row ${role}-row${isError ? ' error-message' : ''}`;
    if (!animate) row.style.animation = 'none';

    const avatarHtml = role === 'assistant'
        ? `<div class="msg-avatar">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 8V4H8"/>
                    <rect width="16" height="12" x="4" y="8" rx="2"/>
                    <path d="M2 14h2"/>
                    <path d="M20 14h2"/>
                    <path d="M15 13v2"/>
                    <path d="M9 13v2"/>
                </svg>
            </div>`
        : `<div class="msg-avatar">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>
                    <circle cx="12" cy="7" r="4"/>
                </svg>
            </div>`;

    let attachmentHtml = '';
    if (files.length > 0) {
        attachmentHtml = '<div class="message-attachment">';
        files.forEach(file => {
            if (file.type && file.type.startsWith('image/')) {
                attachmentHtml += `<img src="${URL.createObjectURL(file)}" alt="${escapeHtml(file.name)}">`;
            } else {
                attachmentHtml += `<span class="file-badge">
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                        <polyline points="14 2 14 8 20 8"/>
                    </svg>
                    ${escapeHtml(file.name)}
                </span>`;
            }
        });
        attachmentHtml += '</div>';
    }

    let modelBadgeHtml = '';
    if (role === 'assistant' && modelName && !isError) {
        modelBadgeHtml = `<span class="model-badge">⚡ ${escapeHtml(modelName)}</span>`;
    }

    // For assistant messages, render markdown links as clickable
    const textHtml = content ? `<div class="msg-text">${formatMessage(content, role)}</div>` : '';

    // Build sources section if available
    let sourcesHtml = '';
    if (sources && sources.length > 0) {
        sourcesHtml = '<div class="msg-sources"><div class="sources-label">🔍 Sources</div>';
        sources.forEach(source => {
            sourcesHtml += `<a href="${escapeHtml(source.link)}" target="_blank" rel="noopener noreferrer" class="source-link">
                <span class="source-title">${escapeHtml(source.title)}</span>
                <span class="source-url">${escapeHtml(new URL(source.link).hostname)}</span>
            </a>`;
        });
        sourcesHtml += '</div>';
    }

    row.innerHTML = `
        <div class="message-wrapper">
            ${avatarHtml}
            <div class="msg-content">
                ${attachmentHtml}
                ${textHtml}
                ${sourcesHtml}
                ${modelBadgeHtml}
            </div>
        </div>
    `;

    chatMessages.appendChild(row);
    scrollToBottom();
}

function showTypingIndicator() {
    const row = document.createElement('div');
    row.className = 'message-row assistant-row';
    row.id = 'typing-indicator';

    row.innerHTML = `
        <div class="message-wrapper">
            <div class="msg-avatar">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 8V4H8"/>
                    <rect width="16" height="12" x="4" y="8" rx="2"/>
                    <path d="M2 14h2"/>
                    <path d="M20 14h2"/>
                    <path d="M15 13v2"/>
                    <path d="M9 13v2"/>
                </svg>
            </div>
            <div class="msg-content">
                <div class="typing-indicator">
                    <span></span>
                    <span></span>
                    <span></span>
                </div>
            </div>
        </div>
    `;

    chatMessages.appendChild(row);
    scrollToBottom();
    return row;
}

function setInputDisabled(disabled) {
    messageInput.disabled = disabled;
    sendButton.disabled = disabled;
    attachButton.disabled = disabled;
}

function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function formatMessage(content, role) {
    // First escape HTML to prevent XSS
    let text = escapeHtml(content);
    
    // For assistant messages, render markdown-style formatting
    if (role === 'assistant') {
        // Convert markdown links [text](url) to clickable <a> tags
        text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, 
            '<a href="$2" target="_blank" rel="noopener noreferrer" class="msg-link">$1</a>');
        
        // Convert **bold** to <strong>
        text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        
        // Convert *italic* to <em>
        text = text.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');
        
        // Convert `inline code` to <code>
        text = text.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');
        
        // Convert plain URLs to clickable links (only those not already in an <a> tag)
        text = text.replace(/(?<!href="|">)(https?:\/\/[^\s<]+)/g, 
            '<a href="$1" target="_blank" rel="noopener noreferrer" class="msg-link">$1</a>');
    }
    
    // Convert newlines to <br> for all messages
    text = text.replace(/\n/g, '<br>');
    
    return text;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
