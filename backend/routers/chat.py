"""
Chat Router — routers/chat.py

Endpoint for RAG-style chat over the extracted lecture context.
Because chat is dynamic, it is NOT cached.
"""

import logging
from fastapi import APIRouter, HTTPException
from langchain_core.messages import HumanMessage, AIMessage, SystemMessage
from langchain_core.output_parsers import StrOutputParser

from models.schemas import ChatRequest, ChatResponse
from services.llm_router import get_router
from services.prompts import CHAT_SYSTEM_TEMPLATE

logger = logging.getLogger("lms-assistant.api.chat")
router = APIRouter()


@router.post("/chat", response_model=ChatResponse)
async def chat_with_lecture(req: ChatRequest):
    if not req.text or not req.question:
        raise HTTPException(status_code=400, detail="Context text and question are required.")

    try:
        # Chat model doesn't need json_mode
        llm = get_router(json_mode=False)
        
        # 1. Build Message History
        messages = []
        
        # System Prompt with Context Injection
        system_content = CHAT_SYSTEM_TEMPLATE.format(text=req.text)
        messages.append(SystemMessage(content=system_content))
        
        # Append Conversation History
        for msg in req.history:
            if msg.role == "user":
                messages.append(HumanMessage(content=msg.content))
            elif msg.role == "assistant":
                messages.append(AIMessage(content=msg.content))
                
        # Append Current Question
        messages.append(HumanMessage(content=req.question))
        
        # 2. Generate Response
        logger.info(f"Chat request received. History length: {len(req.history)}")
        
        chain = llm | StrOutputParser()
        answer = await chain.ainvoke(messages)
        
        return ChatResponse(answer=answer)

    except ValueError as e:
        logger.error(f"LLM Configuration error: {e}")
        raise HTTPException(status_code=500, detail="AI Provider not configured. Check API keys.")
    except Exception as e:
        logger.error(f"Unexpected error during chat: {e}")
        raise HTTPException(status_code=500, detail=f"Chat failed: {str(e)}")
