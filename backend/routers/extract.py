"""
Extract Router — routers/extract.py

Endpoint for generating a structured study summary from lecture text.
Uses Redis caching via SHA-256 hash.
"""

import json
import logging
from fastapi import APIRouter, HTTPException
from langchain_core.output_parsers import StrOutputParser

from models.schemas import ExtractRequest, ExtractResponse, SummaryData
from services.hasher import compute_text_hash
from services.cache import get_cached_result, set_cached_result
from services.llm_router import get_router
from services.prompts import SUMMARY_PROMPT

logger = logging.getLogger("lms-assistant.api.extract")
router = APIRouter()


@router.post("/extract-lecture", response_model=ExtractResponse)
async def extract_lecture(req: ExtractRequest):
    if not req.text or len(req.text.strip()) < 50:
        raise HTTPException(status_code=400, detail="Text too short to summarize.")

    # 1. Compute Hash
    content_hash = compute_text_hash(req.text)

    # 2. Check Cache
    cached_data = await get_cached_result("summary", content_hash)
    if cached_data:
        try:
            summary = SummaryData(**cached_data)
            return ExtractResponse(hash=content_hash, summary=summary, cached=True)
        except Exception as e:
            logger.error(f"Failed to parse cached summary: {e}")
            # Fall through to re-generate

    # 3. Generate via LLM Router
    result_str = ""
    try:
        llm = get_router(json_mode=True)
        
        # Build the LangChain pipeline
        chain = SUMMARY_PROMPT | llm | StrOutputParser()
        
        # Invoke async
        logger.info(f"Generating summary for hash: {content_hash}")
        result_str = await chain.ainvoke({"text": req.text})
        
        # 4. Parse JSON Output
        # LLMs might wrap json in markdown blocks even when instructed not to
        if result_str.startswith("```json"):
            result_str = result_str.replace("```json", "", 1)
            if result_str.endswith("```"):
                result_str = result_str[:-3]
        
        parsed_json = json.loads(result_str.strip())
        summary = SummaryData(**parsed_json)
        
        # 5. Cache Result
        await set_cached_result("summary", content_hash, parsed_json)
        
        return ExtractResponse(hash=content_hash, summary=summary, cached=False)

    except json.JSONDecodeError as e:
        logger.error(f"LLM did not return valid JSON: {result_str} | Error: {e}")
        raise HTTPException(status_code=500, detail="Failed to generate structured summary from AI.")
    except ValueError as e:
        logger.error(f"LLM Configuration error: {e}")
        raise HTTPException(status_code=500, detail="AI Provider not configured. Check API keys.")
    except Exception as e:
        logger.error(f"Unexpected error during summary generation: {e}")
        raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")
