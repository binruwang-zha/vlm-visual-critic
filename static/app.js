/**
 * AetherPlan VLM - Massing Design Critic
 * Frontend Controller (app.js)
 */

document.addEventListener('DOMContentLoaded', () => {
    // State management
    let critiqueHistory = [];
    let selectedFile = null;
    let currentEngine = 'mock';
    let availableModels = [];

    // DOM Cache
    const form = document.getElementById('critic-form');
    const promptInput = document.getElementById('prompt-input');
    const fileInput = document.getElementById('file-input');
    const dropZone = document.getElementById('drop-zone');
    const previewContainer = document.getElementById('preview-container');
    const imagePreview = document.getElementById('image-preview');
    const removePreviewBtn = document.getElementById('remove-preview-btn');
    const btnSubmit = document.getElementById('btn-submit');
    const btnReset = document.getElementById('btn-reset');
    const cardStack = document.getElementById('card-stack');
    const emptyState = document.getElementById('empty-state');
    const iterationCounter = document.getElementById('iteration-counter');
    const ollamaStatusBadge = document.getElementById('ollama-status-badge');
    const ollamaDrawerContainer = document.getElementById('ollama-drawer-container');
    const btnToggleDrawer = document.getElementById('btn-toggle-drawer');
    const drawerContent = document.getElementById('drawer-content');
    const modelSelect = document.getElementById('model-select');
    const btnEngineMock = document.getElementById('btn-engine-mock');
    const btnEngineOllama = document.getElementById('btn-engine-ollama');
    const loadDemoBtn = document.getElementById('load-demo-btn');
    
    // Lightbox modal DOM
    const imageModal = document.getElementById('image-modal');
    const modalImg = document.getElementById('modal-img');
    const btnCloseModal = document.getElementById('btn-close-modal');

    /* ==========================================================================
       INITIALIZATION & SERVICE CONNECTIVITY
       ========================================================================== */
    checkOllamaStatus();

    // Check Ollama server connection and auto-detect vision models
    async function checkOllamaStatus() {
        try {
            const response = await fetch('/api/status');
            const data = await response.json();
            
            const badgeIndicator = ollamaStatusBadge.querySelector('.status-indicator');
            const badgeLabel = ollamaStatusBadge.querySelector('.status-label');

            if (data.status === 'connected') {
                badgeIndicator.className = 'status-indicator status-connected';
                badgeLabel.textContent = 'Ollama: Online';
                availableModels = data.models || [];
                
                // Populate model select dropdown with models
                modelSelect.innerHTML = '';
                if (availableModels.length > 0) {
                    availableModels.forEach(model => {
                        const opt = document.createElement('option');
                        opt.value = model;
                        opt.textContent = model;
                        modelSelect.appendChild(opt);
                    });
                    
                    // Preselect Llava or first model
                    const preselected = availableModels.find(m => m.toLowerCase().includes('llava') || m.toLowerCase().includes('vision')) || availableModels[0];
                    if (preselected) {
                        modelSelect.value = preselected;
                    }
                } else {
                    const opt = document.createElement('option');
                    opt.value = 'llava:latest';
                    opt.textContent = 'llava:latest (not found)';
                    modelSelect.appendChild(opt);
                }
            } else {
                badgeIndicator.className = 'status-indicator status-disconnected';
                badgeLabel.textContent = 'Ollama: Offline';
                setupFallbackModelSelect();
            }
        } catch (e) {
            console.error('Failed to communicate with local status endpoint:', e);
            ollamaStatusBadge.querySelector('.status-indicator').className = 'status-indicator status-disconnected';
            ollamaStatusBadge.querySelector('.status-label').textContent = 'Ollama: Offline';
            setupFallbackModelSelect();
        }
    }

    function setupFallbackModelSelect() {
        modelSelect.innerHTML = '<option value="llava:latest">llava:latest</option>';
    }

    /* ==========================================================================
       DRAG & DROP / FILE INPUT LOGIC
       ========================================================================== */
    // Open file browser when clicking drop zone
    dropZone.addEventListener('click', (e) => {
        // Prevent trigger if clicking on remove button or load demo link
        if (e.target.closest('#remove-preview-btn') || e.target.closest('#load-demo-btn')) return;
        fileInput.click();
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            handleSelectedFile(e.target.files[0]);
        }
    });

    // Drag-over styling hooks
    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.add('dragover');
        }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove('dragover');
        }, false);
    });

    // Drop handler
    dropZone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length > 0) {
            handleSelectedFile(files[0]);
        }
    });

    function handleSelectedFile(file) {
        if (!file.type.startsWith('image/')) {
            alert('Please select a valid image file (PNG, JPG, or JPEG).');
            return;
        }
        selectedFile = file;
        
        // Show local preview
        const reader = new FileReader();
        reader.onload = (e) => {
            imagePreview.src = e.target.result;
            previewContainer.style.display = 'flex';
        };
        reader.readAsDataURL(file);
    }

    // Remove preview click
    removePreviewBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        fileInput.value = '';
        selectedFile = null;
        imagePreview.src = '';
        previewContainer.style.display = 'none';
    });

    // Load dynamic demo image click
    loadDemoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        loadDemoImage();
    });

    function loadDemoImage() {
        const canvas = document.createElement('canvas');
        canvas.width = 800;
        canvas.height = 600;
        const ctx = canvas.getContext('2d');
        
        // Background gradient (Sky to ground)
        const skyGrad = ctx.createLinearGradient(0, 0, 0, 600);
        skyGrad.addColorStop(0, '#bae6fd'); // light blue
        skyGrad.addColorStop(0.4, '#e0f2fe');
        skyGrad.addColorStop(0.4, '#f1f5f9'); // horizon ground
        skyGrad.addColorStop(1, '#cbd5e1'); // foreground gray ground
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, 800, 600);
        
        // Draw ground streets grid lines
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
            ctx.beginPath();
            ctx.moveTo(100 + i * 80, 600);
            ctx.lineTo(350 + i * 15, 240);
            ctx.stroke();
        }
        
        // Perspective building block renderer
        function drawBlock(x, y, w, d, h, colorLeft, colorRight, colorTop) {
            // Front-left face
            ctx.fillStyle = colorLeft;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - w, y - w*0.5);
            ctx.lineTo(x - w, y - w*0.5 - h);
            ctx.lineTo(x, y - h);
            ctx.closePath();
            ctx.fill();
            
            // Front-right face
            ctx.fillStyle = colorRight;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + d, y - d*0.5);
            ctx.lineTo(x + d, y - d*0.5 - h);
            ctx.lineTo(x, y - h);
            ctx.closePath();
            ctx.fill();
            
            // Top face
            ctx.fillStyle = colorTop;
            ctx.beginPath();
            ctx.moveTo(x, y - h);
            ctx.lineTo(x - w, y - w*0.5 - h);
            ctx.lineTo(x - w + d, y - w*0.5 - d*0.5 - h);
            ctx.lineTo(x + d, y - d*0.5 - h);
            ctx.closePath();
            ctx.fill();
        }
        
        // Back row building blocks
        drawBlock(300, 300, 50, 60, 120, '#475569', '#334155', '#64748b');
        drawBlock(420, 280, 40, 50, 160, '#1e3a8a', '#172554', '#3b82f6');
        drawBlock(520, 290, 60, 40, 100, '#475569', '#334155', '#64748b');
        
        // Middle row building blocks
        drawBlock(260, 420, 70, 50, 150, '#0f172a', '#020617', '#1e293b');
        drawBlock(380, 400, 60, 60, 200, '#b5179e', '#7209b7', '#d946ef'); // Landmark Magenta block!
        drawBlock(500, 410, 50, 70, 90, '#475569', '#334155', '#64748b');
        
        // Convert canvas to blob and set file
        canvas.toBlob((blob) => {
            const file = new File([blob], 'demo_urban_massing.png', { type: 'image/png' });
            handleSelectedFile(file);
        }, 'image/png');
    }

    /* ==========================================================================
       ENGINE TOGGLING & SETTINGS DRAWER
       ========================================================================== */
    btnEngineMock.addEventListener('click', () => {
        currentEngine = 'mock';
        btnEngineMock.classList.add('active');
        btnEngineOllama.classList.remove('active');
        ollamaDrawerContainer.style.display = 'none';
    });

    btnEngineOllama.addEventListener('click', () => {
        currentEngine = 'ollama';
        btnEngineOllama.classList.add('active');
        btnEngineMock.classList.remove('active');
        ollamaDrawerContainer.style.display = 'block';
    });

    // Collapsible drawer
    btnToggleDrawer.addEventListener('click', () => {
        btnToggleDrawer.classList.toggle('open');
        drawerContent.classList.toggle('collapsed');
    });

    /* ==========================================================================
       SUBMIT & EVALUATE LOGIC
       ========================================================================== */
    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        if (!selectedFile) {
            alert('Please upload/drop a massing screenshot first.');
            return;
        }

        const prompt = promptInput.value.trim();
        if (!prompt) {
            alert('Please enter a design goal steer.');
            return;
        }

        // Enter loading state
        setLoadingState(true);

        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('prompt', prompt);
        formData.append('engine', currentEngine);
        formData.append('model', modelSelect.value);

        try {
            const response = await fetch('/api/evaluate', {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || errorData.error || 'Server error occurred.');
            }

            const evaluation = await response.json();
            
            // Build historical critique card object
            // Compress image to a low-res dataURL so it fits within localStorage constraints (~2.5MB total limit)
            compressImageForHistory(selectedFile, (compressedDataUrl) => {
                const historyItem = {
                    id: Date.now(),
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    date: new Date().toLocaleDateString([], { month: 'short', day: 'numeric' }),
                    prompt: prompt,
                    image: compressedDataUrl,
                    engine: currentEngine,
                    score: evaluation.score,
                    summary: evaluation.summary,
                    critique: evaluation.critique,
                    volumetric_critique: evaluation.volumetric_critique,
                    pedestrian_critique: evaluation.pedestrian_critique,
                    publicSpace_critique: evaluation.publicSpace_critique,
                    horizontaLinkage_critique: evaluation.horizontaLinkage_critique,
                    // Store advice items with completed=false state
                    advice: (evaluation.advice || []).map(text => ({ text, checked: false }))
                };

                // Add to start of history array (newest on top)
                critiqueHistory.unshift(historyItem);
                saveHistoryToStorage();
                renderCritiqueStack();
                
                // Success feedback and form resetting
                clearFormInputs();
            });

        } catch (err) {
            alert(`Evaluation Failed: ${err.message}`);
            console.error(err);
        } finally {
            setLoadingState(false);
        }
    });

    function setLoadingState(isLoading) {
        if (isLoading) {
            btnSubmit.disabled = true;
            btnSubmit.querySelector('.btn-text').style.display = 'none';
            btnSubmit.querySelector('.spinner').style.display = 'inline-block';
        } else {
            btnSubmit.disabled = false;
            btnSubmit.querySelector('.btn-text').style.display = 'inline-flex';
            btnSubmit.querySelector('.spinner').style.display = 'none';
        }
    }

    function clearFormInputs() {
        // We clear the image but preserve the prompt so user can iterate quickly on the same goal
        fileInput.value = '';
        selectedFile = null;
        imagePreview.src = '';
        previewContainer.style.display = 'none';
    }

    // Utility to resize and compress screenshots so they don't break localStorage limit (5MB)
    function compressImageForHistory(file, callback) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 400; // Keep width compact
                let width = img.width;
                let height = img.height;
                
                if (width > MAX_WIDTH) {
                    height = Math.round((height * MAX_WIDTH) / width);
                    width = MAX_WIDTH;
                }
                
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                
                // Extract compressed JPEG dataURL
                const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
                callback(dataUrl);
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }

    /* ==========================================================================
       HISTORY PERSISTENCE & RENDERING
       ========================================================================== */
    function saveHistoryToStorage() {
        try {
            localStorage.setItem('aetherplan_critique_history', JSON.stringify(critiqueHistory));
        } catch (e) {
            console.error('Storage full! Clearing oldest history items to make space.', e);
            if (critiqueHistory.length > 1) {
                critiqueHistory.pop(); // Remove oldest item
                saveHistoryToStorage();
            }
        }
    }

    function loadHistoryFromStorage() {
        const stored = localStorage.getItem('aetherplan_critique_history');
        if (stored) {
            try {
                critiqueHistory = JSON.parse(stored);
                renderCritiqueStack();
            } catch (e) {
                console.error('Failed to parse critique history from storage.', e);
                critiqueHistory = [];
            }
        }
    }

    // Reset button handler
    btnReset.addEventListener('click', (e) => {
        e.preventDefault();
        if (confirm('Are you sure you want to clear all iteration history? This cannot be undone.')) {
            critiqueHistory = [];
            saveHistoryToStorage();
            renderCritiqueStack();
        }
    });

    // Render history card stack
    function renderCritiqueStack() {
        // Update counters
        iterationCounter.textContent = `${critiqueHistory.length} Iteration${critiqueHistory.length === 1 ? '' : 's'}`;

        // Clear stack (excluding empty state)
        const cards = cardStack.querySelectorAll('.critique-card');
        cards.forEach(c => c.remove());

        if (critiqueHistory.length === 0) {
            emptyState.style.display = 'flex';
            return;
        }

        emptyState.style.display = 'none';

        critiqueHistory.forEach((item, index) => {
            const card = document.createElement('div');
            card.className = 'design-card critique-card';
            card.dataset.id = item.id;
            
            // Map score color class
            const numScore = parseFloat(item.score) || 0.0;
            let scoreClass = 'score-low';
            if (numScore >= 7.5) {
                scoreClass = 'score-high';
            } else if (numScore >= 5.0) {
                scoreClass = 'score-medium';
            }

            // Calculation of stroke dash offset for SVG circle
            const dashArray = `${numScore * 10}, 100`;
            const iterationNumber = critiqueHistory.length - index;

            // Determine engine badge
            const isOllama = item.engine === 'ollama';
            const badgeHtml = isOllama 
                ? `<span class="engine-badge badge-vlm"><i class="fa-solid fa-brain"></i> Live VLM</span>`
                : `<span class="engine-badge badge-mock"><i class="fa-solid fa-flask"></i> Mock</span>`;

            // Build bullet points for advice list
            let adviceHtml = '';
            if (item.advice && item.advice.length > 0) {
                adviceHtml = `
                    <div class="detail-section">
                        <h4 class="steer-title"><i class="fa-solid fa-list-check"></i> Actionable Steer</h4>
                        <ul class="actionable-steer-list">
                            ${item.advice.map((adv) => {
                                const text = typeof adv === 'string' ? adv : (adv.text || '');
                                return `
                                    <li class="steer-item">
                                        <span class="steer-bullet">•</span>
                                        <span class="steer-text">${escapeHtml(text)}</span>
                                    </li>
                                `;
                            }).join('')}
                        </ul>
                    </div>
                `;
            }

            card.innerHTML = `
                <!-- Header -->
                <div class="critique-card-header">
                    <div class="card-title-block">
                        <div class="card-meta-line">
                            <span class="card-iteration-label">Iteration #${iterationNumber}</span>
                            ${badgeHtml}
                        </div>
                        <h3 class="card-goal-steer">"${escapeHtml(item.prompt)}"</h3>
                    </div>
                    <div class="score-chart-container">
                        <svg viewBox="0 0 36 36" class="circular-chart">
                            <path class="circle-bg" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                            <path class="circle ${scoreClass}" stroke-dasharray="${dashArray}" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                            <text x="18" y="19" class="percentage">${numScore.toFixed(1)}</text>
                            <text x="18" y="27" class="score-scale">/10</text>
                        </svg>
                    </div>
                </div>

                <!-- Body layout -->
                <div class="critique-card-body">
                    <div class="critique-thumbnail-frame" data-img-src="${item.image}">
                        <img src="${item.image}" alt="Design iteration ${iterationNumber}">
                        <div class="zoom-overlay"><i class="fa-solid fa-magnifying-glass-plus"></i></div>
                    </div>
                    
                    <div class="critique-details">
                        <div class="detail-section">
                            <h4 class="summary-title"><i class="fa-regular fa-eye"></i> Design Summary</h4>
                            <p>${escapeHtml(item.summary)}</p>
                        </div>
                        
                        ${(() => {
                            if (item.volumetric_critique || item.pedestrian_critique || item.publicSpace_critique || item.horizontaLinkage_critique) {
                                return `
                                    <div class="detail-section">
                                        <h4 class="critic-title"><i class="fa-solid fa-cube"></i> Volumetrics & Scale</h4>
                                        <p>${escapeHtml(item.volumetric_critique || 'N/A')}</p>
                                    </div>
                                    <div class="detail-section">
                                        <h4 class="critic-title"><i class="fa-solid fa-person-walking"></i> Pedestrian & Ground Interface</h4>
                                        <p>${escapeHtml(item.pedestrian_critique || 'N/A')}</p>
                                    </div>
                                    <div class="detail-section">
                                        <h4 class="critic-title"><i class="fa-solid fa-users"></i> Public Space for Activity</h4>
                                        <p>${escapeHtml(item.publicSpace_critique || 'N/A')}</p>
                                    </div>
                                    <div class="detail-section">
                                        <h4 class="critic-title"><i class="fa-solid fa-link"></i> Horizontal Linkage & Skybridges</h4>
                                        <p>${escapeHtml(item.horizontaLinkage_critique || 'N/A')}</p>
                                    </div>
                                `;
                            } else {
                                return `
                                    <div class="detail-section">
                                        <h4 class="critic-title"><i class="fa-solid fa-scale-balanced"></i> Architectural Critique</h4>
                                        <p>${escapeHtml(item.critique || 'N/A')}</p>
                                    </div>
                                `;
                            }
                        })()}
                        
                        ${adviceHtml}
                    </div>
                </div>

                <!-- Footer details -->
                <div class="critique-card-footer">
                    <span class="footer-item"><i class="fa-regular fa-calendar"></i> ${item.date}</span>
                    <span class="footer-item"><i class="fa-regular fa-clock"></i> ${item.timestamp}</span>
                </div>
            `;

            cardStack.appendChild(card);
        });

        // No dynamic checkboxes needed (bullet list used instead)

        // Add event listeners for image thumbnail lightboxes
        cardStack.querySelectorAll('.critique-thumbnail-frame').forEach(frame => {
            frame.addEventListener('click', () => {
                const imgSrc = frame.dataset.imgSrc;
                modalImg.src = imgSrc;
                imageModal.style.display = 'flex';
            });
        });
    }

    function escapeHtml(text) {
        if (!text) return '';
        const map = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        };
        return text.replace(/[&<>"']/g, function(m) { return map[m]; });
    }

    /* ==========================================================================
       MODAL LIGHTBOX MECHANICS
       ========================================================================== */
    btnCloseModal.addEventListener('click', () => {
        imageModal.style.display = 'none';
        modalImg.src = '';
    });

    imageModal.addEventListener('click', (e) => {
        if (e.target === imageModal) {
            imageModal.style.display = 'none';
            modalImg.src = '';
        }
    });

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && imageModal.style.display === 'flex') {
            imageModal.style.display = 'none';
            modalImg.src = '';
        }
    });

    // Safely load history as the last step after all listeners are registered
    try {
        loadHistoryFromStorage();
    } catch (e) {
        console.error("Critical: Failed to load design history from storage.", e);
    }
});
