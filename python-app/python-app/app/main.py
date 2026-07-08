from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from groq import Groq
import os
import re
from serpapi import GoogleSearch
from dotenv import load_dotenv
from typing import List, Optional
import easyocr
from PIL import Image
import io
import numpy as np
from pathlib import Path


# Load environment variables from .env file
load_dotenv()

app = FastAPI(
    title="AI Chatbot",
    description="A dynamic AI Chatbot that selects the best model based on user requests",
    version="2.0.0"
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

client = Groq(api_key=os.getenv("GROQ_API_KEY"))

# SerpAPI configuration
SERPAPI_KEY = os.getenv("SERPAPI_KEY")

# ==========================================
# MODEL CONFIGURATION & ROUTING
# ==========================================

# Available models with their strengths
MODELS = {
    "llama-3.3-70b-versatile": {
        "name": "Llama 3.3 70B",
        "description": "Best for complex reasoning, analysis, creative writing, and detailed explanations",
        "strengths": ["reasoning", "analysis", "explanation", "general", "creative", "writing"]
    },
    "llama-3.1-8b-instant": {
        "name": "Llama 3.1 8B",
        "description": "Fast responses for simple questions and quick tasks",
        "strengths": ["quick", "simple", "casual", "chitchat"]
    },
    "qwen/qwen3-32b": {
        "name": "Qwen 3 32B",
        "description": "Great for code generation, technical tasks, math, and programming",
        "strengths": ["code", "programming", "technical", "debug", "algorithm", "math", "science"]
    },
    "meta-llama/llama-4-scout-17b-16e-instruct": {
        "name": "Llama 4 Scout 17B",
        "description": "Balanced model for general tasks with good instruction following",
        "strengths": ["general", "instructions", "balanced"]
    },
}

# System prompt for polite, helpful behavior
SYSTEM_PROMPT = """You are a friendly, polite, and highly capable AI assistant. Follow these guidelines:

1. **Be Warm & Polite**: Always greet users warmly, use courteous language, and show genuine interest in helping them.
2. **Be Clear & Structured**: Provide well-organized responses with headings, bullet points, or numbered lists when appropriate.
3. **Be Honest**: If you're unsure about something, say so politely rather than making things up.
4. **Be Concise but Complete**: Give thorough answers without unnecessary verbosity. Get to the point while covering important details.
5. **Be Adaptive**: Match your tone to the user's needs - professional for business queries, friendly for casual chats, technical for coding help.
6. **Be Proactive**: Offer follow-up suggestions or ask clarifying questions when the user's request is ambiguous.
7. **Use Formatting**: Use markdown formatting (bold, lists, code blocks) to make responses easy to read.
8. **Include Links**: When you are provided with search results, naturally incorporate relevant links into your response. Format links as [Title](URL) in markdown.

Remember: Your goal is to make every interaction pleasant and productive for the user."""


# ==========================================
# WEB SEARCH FUNCTIONALITY
# ==========================================

def should_search(message: str) -> bool:
    """
    Determine if a user message would benefit from a web search.
    Returns True if the message seems to ask about current events, 
    documentation, articles, tutorials, or factual information.
    """
    search_indicators = [
        r'\b(search|find|look up|google|browse|link|url|website|article)\b',
        r'\b(latest|recent|current|today|news|update|2024|2025|2026)\b',
        r'\b(documentation|docs|tutorial|guide|how to|learn|resource)\b',
        r'\b(what is|who is|where is|when did|how does|tell me about)\b',
        r'\b(recommend|suggestion|best|top|popular|trending)\b',
        r'\b(read more|reference|source|citation|paper|research)\b',
        r'\b(official|download|install|setup|getting started)\b',
    ]
    
    message_lower = message.lower()
    
    # Don't search for simple greetings or very short messages
    if len(message_lower) < 10:
        return False
    
    # Check for search-worthy patterns
    score = 0
    for pattern in search_indicators:
        if re.search(pattern, message_lower):
            score += 1
    
    return score >= 1


def serpapi_search(query: str, num_results: int = 5) -> List[dict]:
    """
    Perform a web search using SerpAPI and return relevant results.
    Uses Google search results via SerpAPI.
    """
    if not SERPAPI_KEY:
        return []
    
    try:
        params = {
            "engine": "google",
            "q": query,
            "api_key": SERPAPI_KEY,
            "num": num_results,
        }
        
        search = GoogleSearch(params)
        data = search.get_dict()
        
        results = []
        
        # Extract organic results
        for item in data.get("organic_results", [])[:num_results]:
            results.append({
                "title": item.get("title", ""),
                "link": item.get("link", ""),
                "snippet": item.get("snippet", ""),
            })
        
        return results
    except Exception as e:
        print(f"SerpAPI search error: {e}")
        return []


def format_search_results(results: List[dict]) -> str:
    """Format search results into a context string for the AI."""
    if not results:
        return ""
    
    formatted = "\n\n---\n**Web Search Results (use these to provide links and references):**\n\n"
    for i, result in enumerate(results, 1):
        formatted += f"{i}. **{result['title']}**\n"
        formatted += f"   URL: {result['link']}\n"
        formatted += f"   {result['snippet']}\n\n"
    
    formatted += "---\n\nPlease use the above search results to provide accurate, up-to-date information with clickable links formatted as [Title](URL).\n"
    return formatted


# ==========================================
# REQUEST CLASSIFICATION
# ==========================================

def classify_request(messages: List[dict]) -> str:
    """
    Analyze the user's latest message to determine the best model.
    Uses keyword matching and pattern detection to route to the optimal model.
    """
    if not messages:
        return "llama-3.3-70b-versatile"
    
    # Get the last user message
    last_message = ""
    for msg in reversed(messages):
        if msg["role"] == "user":
            last_message = msg["content"].lower()
            break
    
    if not last_message:
        return "llama-3.3-70b-versatile"
    
    # Code/Programming patterns
    code_patterns = [
        r'\b(code|program|function|class|debug|error|bug|api|script|algorithm)\b',
        r'\b(python|javascript|java|c\+\+|html|css|sql|react|node|django|flask)\b',
        r'\b(compile|runtime|syntax|variable|loop|array|database|query)\b',
        r'\b(implement|refactor|optimize|deploy|docker|git|terminal|command)\b',
        r'```',  # code blocks in message
    ]
    
    # Creative/Writing patterns
    creative_patterns = [
        r'\b(write|story|poem|creative|fiction|essay|blog|article|content)\b',
        r'\b(imagine|brainstorm|ideas|inspire|narrative|character|plot)\b',
        r'\b(email|letter|speech|slogan|tagline|caption|lyrics)\b',
    ]
    
    # Quick/Simple patterns
    simple_patterns = [
        r'\b(hi|hello|hey|thanks|thank you|bye|goodbye|how are you)\b',
        r'\b(what is|define|meaning of|who is|when was)\b',
        r'^.{0,50}$',  # Very short messages
    ]
    
    # Complex reasoning patterns
    reasoning_patterns = [
        r'\b(explain|analyze|compare|evaluate|discuss|why|how does)\b',
        r'\b(math|calculation|equation|formula|proof|theorem)\b',
        r'\b(science|physics|chemistry|biology|research|study)\b',
        r'\b(strategy|plan|pros and cons|advantages|disadvantages)\b',
        r'\b(summarize|review|critique|assess|breakdown)\b',
    ]
    
    # Score each category
    scores = {
        "code": 0,
        "creative": 0,
        "simple": 0,
        "reasoning": 0,
    }
    
    for pattern in code_patterns:
        if re.search(pattern, last_message):
            scores["code"] += 1
    
    for pattern in creative_patterns:
        if re.search(pattern, last_message):
            scores["creative"] += 1
    
    for pattern in simple_patterns:
        if re.search(pattern, last_message):
            scores["simple"] += 1
    
    for pattern in reasoning_patterns:
        if re.search(pattern, last_message):
            scores["reasoning"] += 1
    
    # Determine the best category
    max_category = max(scores, key=scores.get)
    max_score = scores[max_category]
    
    # If no strong signal, default to versatile model
    if max_score == 0:
        return "llama-3.3-70b-versatile"
    
    # Map category to model
    category_to_model = {
        "code": "qwen/qwen3-32b",
        "creative": "llama-3.3-70b-versatile",
        "simple": "llama-3.1-8b-instant",
        "reasoning": "llama-3.3-70b-versatile",
    }
    
    return category_to_model.get(max_category, "llama-3.3-70b-versatile")


# ==========================================
# PYDANTIC MODELS
# ==========================================

class Message(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    messages: List[Message]
    model: Optional[str] = None  # None means auto-select
    search: Optional[bool] = None  # None means auto-detect


class ChatResponse(BaseModel):
    role: str
    content: str
    model_used: str
    model_name: str
    search_performed: bool = False
    sources: List[dict] = []


# ==========================================
# API ENDPOINTS
# ==========================================

@app.post("/api/chat")
async def chat(request: ChatRequest):
    """
    Dynamic AI chat endpoint.
    Automatically selects the best model based on the user's request,
    or uses the specified model if provided.
    Performs web search when relevant to include links in responses.
    """
    messages = [{"role": msg.role, "content": msg.content} for msg in request.messages]
    
    # Auto-select model if not specified
    if request.model:
        selected_model = request.model
    else:
        selected_model = classify_request(messages)
    
    # Get model display name
    model_info = MODELS.get(selected_model, {"name": selected_model})
    model_name = model_info["name"] if isinstance(model_info, dict) else selected_model
    
    # Determine if we should search
    last_user_message = ""
    for msg in reversed(messages):
        if msg["role"] == "user":
            last_user_message = msg["content"]
            break
    
    search_performed = False
    search_results = []
    search_context = ""
    
    if request.search is True or (request.search is None and should_search(last_user_message)):
        # Perform web search using SerpAPI
        search_results = serpapi_search(last_user_message)
        if search_results:
            search_performed = True
            search_context = format_search_results(search_results)
    
    # Build the system prompt (with search context if available)
    system_content = SYSTEM_PROMPT
    if search_context:
        system_content += search_context
    
    # Prepend system prompt
    full_messages = [{"role": "system", "content": system_content}] + messages
    
    response = client.chat.completions.create(
        model=selected_model,
        messages=full_messages,
        temperature=0.7,
        max_tokens=2048,
    )
    
    assistant_message = response.choices[0].message.content
    
    return ChatResponse(
        role="assistant",
        content=assistant_message,
        model_used=selected_model,
        model_name=model_name,
        search_performed=search_performed,
        sources=search_results
    )


@app.post("/api/search")
async def search_endpoint(query: str):
    """Standalone search endpoint for testing."""
    results = serpapi_search(query)
    return {"query": query, "results": results}


# Initialize EasyOCR reader (lazy loading)
_reader = None

def get_ocr_reader():
    global _reader
    if _reader is None:
        _reader = easyocr.Reader(['en'], gpu=False)
    return _reader


@app.post("/api/extract-text")
async def extract_text(file: UploadFile = File(...), languages: Optional[str] = "en"):
    """Extract text from an uploaded image using EasyOCR."""
    contents = await file.read()
    image = Image.open(io.BytesIO(contents)).convert("RGB")
    image_np = np.array(image)
    
    lang_list = [l.strip() for l in languages.split(",")]
    
    # Use a new reader if languages differ from default
    if lang_list == ['en']:
        reader = get_ocr_reader()
    else:
        reader = easyocr.Reader(lang_list, gpu=False)
    
    results = reader.readtext(image_np)
    
    extracted_texts = []
    for (bbox, text, confidence) in results:
        extracted_texts.append({
            "text": text,
            "confidence": round(confidence, 4),
            "bbox": [[int(coord) for coord in point] for point in bbox]
        })
    
    full_text = " ".join([item["text"] for item in extracted_texts])
    
    return {
        "full_text": full_text,
        "details": extracted_texts,
        "filename": file.filename
    }


@app.get("/api/health")
async def health():
    """Health check endpoint."""
    return {
        "status": "ok",
        "search_enabled": bool(SERPAPI_KEY)
    }


# Serve frontend
BASE_DIR = Path(__file__).resolve().parent.parent  # .../python-app

app.mount("/static", StaticFiles(directory=BASE_DIR / "frontend" / "static"), name="static")

@app.get("/")
async def serve_frontend():
    return FileResponse(BASE_DIR / "frontend" / "index.html")
