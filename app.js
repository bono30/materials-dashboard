/**
 * Dashboard Logic - Materials Engineering PDF Analyzer
 */

// DOM Elements
const Elements = {
    apiKeyInput: document.getElementById('apiKey'),
    docTypeSelect: document.getElementById('docType'),
    dropZone: document.getElementById('dropZone'),
    fileInput: document.getElementById('fileInput'),
    fileInfo: document.getElementById('fileInfo'),
    fileName: document.getElementById('fileName'),
    removeFileBtn: document.getElementById('removeFileBtn'),
    analyzeBtn: document.getElementById('analyzeBtn'),
    
    statusBadge: document.getElementById('statusBadge'),
    statusText: document.querySelector('.status-text'),
    
    emptyState: document.getElementById('emptyState'),
    loadingState: document.getElementById('loadingState'),
    loadingDesc: document.getElementById('loadingDesc'),
    progressFill: document.getElementById('progressFill'),
    analysisResults: document.getElementById('analysisResults'),
    
    sectionsList: document.getElementById('sectionsList'),
    sectionContent: document.getElementById('sectionContent')
};

// State
let selectedFile = null;
let extractedText = "";
let analysisData = null; 

// Prompts Map based on Document Type
const SECTIONS_CONFIG = {
    academico: [
        { id: 'resumo', label: 'Resumo / Abstract' },
        { id: 'introducao', label: 'Introdução' },
        { id: 'objetivos', label: 'Objetivos' },
        { id: 'revisao', label: 'Revisão Bibliográfica' },
        { id: 'metodologia', label: 'Materiais e Métodos' },
        { id: 'resultados', label: 'Resultados e Discussões' },
        { id: 'conclusoes', label: 'Conclusões' },
        { id: 'referencias', label: 'Referências' }
    ],
    relatorio: [
        { id: 'metodologia', label: 'Materiais e Métodos' },
        { id: 'resultados', label: 'Resultados e Discussões' },
        { id: 'parecer', label: 'Parecer Técnico' },
        { id: 'referencias', label: 'Referências' }
    ]
};

// Initialization
function init() {
    setupEventListeners();
    checkStoredVars();
}

function checkStoredVars() {
    // Basic local storage for convenience, not super secure but good for UX.
    const storedApiKey = localStorage.getItem('gemini_api_key');
    if (storedApiKey) {
        Elements.apiKeyInput.value = storedApiKey;
    }
}

// Event Listeners
function setupEventListeners() {
    // API KEY save
    Elements.apiKeyInput.addEventListener('change', (e) => {
        localStorage.setItem('gemini_api_key', e.target.value.trim());
        validateReadyState();
    });

    // File Drag & Drop
    Elements.dropZone.addEventListener('click', () => Elements.fileInput.click());
    
    Elements.dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        Elements.dropZone.classList.add('drag-over');
    });

    Elements.dropZone.addEventListener('dragleave', () => {
        Elements.dropZone.classList.remove('drag-over');
    });

    Elements.dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        Elements.dropZone.classList.remove('drag-over');
        if (e.dataTransfer.files.length) {
            handleFileUpload(e.dataTransfer.files[0]);
        }
    });

    Elements.fileInput.addEventListener('change', (e) => {
        if (e.target.files.length) {
            handleFileUpload(e.target.files[0]);
        }
    });

    Elements.removeFileBtn.addEventListener('click', (e) => {
        e.stopPropagation(); // prevent opening file dialog
        selectedFile = null;
        extractedText = "";
        Elements.fileInput.value = "";
        
        Elements.fileInfo.classList.add('hidden');
        Elements.dropZone.querySelector('p').classList.remove('hidden');
        Elements.dropZone.querySelector('.upload-icon').classList.remove('hidden');
        
        validateReadyState();
    });

    Elements.analyzeBtn.addEventListener('click', startAnalysis);
}

// Handle File Selection
function handleFileUpload(file) {
    if (file.type !== "application/pdf") {
        alert("Por favor, selecione um arquivo PDF.");
        return;
    }

    selectedFile = file;
    Elements.fileName.textContent = file.name;
    
    Elements.dropZone.querySelector('p').classList.add('hidden');
    Elements.dropZone.querySelector('.upload-icon').classList.add('hidden');
    Elements.fileInfo.classList.remove('hidden');

    validateReadyState();
}

// Validate if ready to analyze
function validateReadyState() {
    const hasKey = Elements.apiKeyInput.value.trim().length > 0;
    const hasFile = selectedFile !== null;

    Elements.analyzeBtn.disabled = !(hasKey && hasFile);

    if (hasKey && hasFile) {
        updateStatus('Pronto para Análise', 'idle');
    } else {
        updateStatus('Aguardando Documento/Chave', 'idle');
    }
}

// Update Status Badge
function updateStatus(text, type) {
    Elements.statusText.textContent = text;
    Elements.statusBadge.className = `status-badge ${type}`;
}

// --- CORE LOGIC ---

async function startAnalysis() {
    try {
        const apiKey = Elements.apiKeyInput.value.trim();
        const docType = Elements.docTypeSelect.value;
        
        showLoadingState("Extraindo texto do PDF...");
        updateProgress(10);
        updateStatus('Processando...', 'processing');

        // 1. Extract Text from PDF
        const pdfText = await extractTextFromPDF(selectedFile);
        
        if (!pdfText || pdfText.length < 50) {
            throw new Error("Não foi possível extrair texto suficiente deste PDF. Ele pode ser escaneado como imagem.");
        }

        updateProgress(40);
        showLoadingState("Analisando com IA (isso pode demorar minutos)....");

        // 2. Call Gemini
        analysisData = await analyzeTextWithGemini(pdfText, docType, apiKey);

        updateProgress(100);
        
        // 3. Render Results
        renderResults(docType);
        updateStatus('Análise Concluída', 'success');

    } catch (error) {
        console.error("Erro na análise:", error);
        alert(`Erro: ${error.message}`);
        resetToEmptyState();
        updateStatus('Erro na Análise', 'error');
    }
}

// Extract PDF Text using pdf.js
async function extractTextFromPDF(file) {
    return new Promise((resolve, reject) => {
        const fileReader = new FileReader();
        fileReader.onload = async function() {
            try {
                const typedarray = new Uint8Array(this.result);
                const pdf = await pdfjsLib.getDocument(typedarray).promise;
                let fullText = "";
                
                // Read all pages. Note: For very huge PDFs, we might need chunking.
                // Assuming standard sizes here, Gemini 2.5 context window is huge.
                for (let i = 1; i <= pdf.numPages; i++) {
                    const page = await pdf.getPage(i);
                    const textContent = await page.getTextContent();
                    const pageText = textContent.items.map(item => item.str).join(' ');
                    fullText += `\n\n--- PAGE ${i} ---\n\n` + pageText;
                }
                
                resolve(fullText);
            } catch (err) {
                reject(err);
            }
        };
        fileReader.readAsArrayBuffer(file);
    });
}

// Simulate / Call Gemini API
async function analyzeTextWithGemini(text, docType, apiKey) {
    const sections = SECTIONS_CONFIG[docType];
    const sectionsListText = sections.map(s => `- ${s.label}`).join('\n');
    
    const systemPrompt = `Você é um avaliador acadêmico e técnico SÊNIOR da área de Engenharia de Materiais.
Sua missão é avaliar um documento texto extraído de um PDF e fornecer uma análise minuciosa, item por item, linha por linha quando necessário.

Você deve estruturar a sua resposta OBRIGATORIAMENTE em JSON, contendo chaves exatas para as seções solicitadas de acordo com o tipo de documento.
Para este documento, o tipo é: ${docType.toUpperCase()}. 
As seções esperadas no JSON são:
${sections.map(s => `"${s.id}"`).join(', ')}

Para cada seção, o valor deve ser uma string formatada em Markdown, contendo:
1. Avaliação geral de coerência técnica da seção baseada nos preceitos da Engenharia de Materiais.
2. Apontamento de erros conceituais ou lógicos (se houver).
3. Propostas de melhorias, reescritas e correções (mostre o "Como estava" e "Como deveria ser").
4. Eliminação de partes irrelevantes ou prolixas.
5. Verificação se os resultados foram discutidos adequadamente e embasados (na seção apropriada).

Seja exigente, rigoroso, mas didático. Formate bem usando headers (###), listas (-), e bold (**).

IMPORTANTE: 
- Retorne APENAS o JSON válido. Nenhuma marcação \`\`\`json em volta, apenas o objeto literal, ou certifique-se de que é fácil de fazer parse.
- Caso o PDF não contenha uma das seções, retorne na chave correspondente um aviso "Seção não encontrada no texto extraído ou não aplicável."

Texto do Documento:
${text.substring(0, 80000)} // Truncando por segurança. (Adjust length if using proper models)
`;

    // Real API Call Setup for Gemini
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
    
    // Config Gemini Request
    const requestBody = {
        contents: [{
            parts: [{ text: systemPrompt }]
        }],
        generationConfig: {
            temperature: 0.2, // Low temp for analytical consistency
            response_mime_type: "application/json" // Force JSON output if model supports it natively
        }
    };

    const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error?.message || "Erro desconhecido na API do Gemini.");
    }

    const data = await response.json();
    let responseText = data.candidates[0].content.parts[0].text;
    
    try {
        // Sanitize response just in case it brings markdown block backticks
        responseText = responseText.replace(/```json\n/g, '').replace(/```\n?/g, '');
        return JSON.parse(responseText);
    } catch (e) {
        console.error("Failed to parse JSON", responseText);
        throw new Error("A IA não retornou um formato estruturado válido.");
    }
}

// UI Rendering Methods
function showLoadingState(desc) {
    Elements.emptyState.classList.add('hidden');
    Elements.analysisResults.classList.add('hidden');
    Elements.loadingState.classList.remove('hidden');
    Elements.loadingDesc.textContent = desc;
}

function updateProgress(percent) {
    Elements.progressFill.style.width = `${percent}%`;
}

function resetToEmptyState() {
    Elements.loadingState.classList.add('hidden');
    Elements.analysisResults.classList.add('hidden');
    Elements.emptyState.classList.remove('hidden');
    updateProgress(0);
}

function renderResults(docType) {
    Elements.loadingState.classList.add('hidden');
    Elements.emptyState.classList.add('hidden');
    Elements.analysisResults.classList.remove('hidden');

    const sections = SECTIONS_CONFIG[docType];
    Elements.sectionsList.innerHTML = '';
    
    // Create tabs
    sections.forEach((section, index) => {
        const li = document.createElement('li');
        li.className = `section-tab ${index === 0 ? 'active' : ''}`;
        li.dataset.sectionId = section.id;
        li.innerHTML = `
            ${section.label}
            <span class="section-score"><i data-lucide="chevron-right"></i></span>
        `;
        
        li.addEventListener('click', () => switchTab(section.id, sections));
        Elements.sectionsList.appendChild(li);
        
        // Render first tab content initially
        if (index === 0) {
            renderSectionContent(section.id);
        }
    });
    
    lucide.createIcons();
}

function switchTab(sectionId, allSections) {
    // Update active class
    const tabs = document.querySelectorAll('.section-tab');
    tabs.forEach(tab => {
        if (tab.dataset.sectionId === sectionId) {
            tab.classList.add('active');
        } else {
            tab.classList.remove('active');
        }
    });

    // Render corresponding markdown
    renderSectionContent(sectionId);
}

function renderSectionContent(sectionId) {
    if (!analysisData) return;
    
    const rawMarkdown = analysisData[sectionId] || "### Sem dados\nA IA não retornou informações para esta seção.";
    
    // Replace custom highlight markers if Gemini puts any. We told it to use bold, but we can intercept custom things here.
    const htmlContent = marked.parse(rawMarkdown);
    
    Elements.sectionContent.innerHTML = htmlContent;
    
    // Add custom styling classes to elements after marked parses them
    const blockquotes = Elements.sectionContent.querySelectorAll('blockquote');
    blockquotes.forEach(bq => {
        if (bq.textContent.toLowerCase().includes('como deveria ser') || bq.textContent.toLowerCase().includes('sugestão')) {
            bq.classList.add('suggestion-highlight');
        } else if (bq.textContent.toLowerCase().includes('erro') || bq.textContent.toLowerCase().includes('incorreto')) {
            bq.classList.add('error-highlight');
        }
    });
 }

// Startup
document.addEventListener('DOMContentLoaded', init);
