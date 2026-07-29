"""
Quiz Router — routers/quiz.py

Endpoint for generating interactive MCQ quizzes from lecture text.
Uses Redis caching via SHA-256 hash.
"""

import json
import logging
from fastapi import APIRouter, HTTPException
from langchain_core.output_parsers import StrOutputParser

from models.schemas import QuizRequest, QuizResponse, QuizQuestion
from services.hasher import compute_text_hash
from services.cache import get_cached_result, set_cached_result
from services.llm_router import get_router
from services.prompts import QUIZ_PROMPT

logger = logging.getLogger("lms-assistant.api.quiz")
router = APIRouter()


@router.post("/generate-quiz", response_model=QuizResponse)
async def generate_quiz(req: QuizRequest):
    if not req.text or len(req.text.strip()) < 50:
        raise HTTPException(status_code=400, detail="Text too short to generate quiz.")

    # 1. Compute Hash (include count in hash to differentiate 5 vs 10 questions)
    content_hash = compute_text_hash(f"{req.text}_{req.count}")

    # 2. Check Cache
    cached_data = await get_cached_result("quiz", content_hash)
    if cached_data:
        try:
            questions = [QuizQuestion(**q) for q in cached_data]
            return QuizResponse(hash=content_hash, questions=questions, cached=True)
        except Exception as e:
            logger.error(f"Failed to parse cached quiz: {e}")
            # Fall through to re-generate

    # 3. Generate via LLM Router
    result_str = ""
    try:
        llm = get_router(json_mode=True)
        
        chain = QUIZ_PROMPT | llm | StrOutputParser()
        
        logger.info(f"Generating {req.count} questions for hash: {content_hash}")
        result_str = await chain.ainvoke({
            "text": req.text,
            "count": req.count
        })
        
        # 4. Parse JSON Output
        if result_str.startswith("```json"):
            result_str = result_str.replace("```json", "", 1)
            if result_str.endswith("```"):
                result_str = result_str[:-3]
        
        parsed_json = json.loads(result_str.strip())
        
        # Ensure it's a list
        if isinstance(parsed_json, dict) and "questions" in parsed_json:
            parsed_json = parsed_json["questions"]
        elif not isinstance(parsed_json, list):
            raise ValueError("Expected JSON array")
            
        questions = [QuizQuestion(**q) for q in parsed_json]
        
        # 5. Cache Result
        # Convert Pydantic models back to dict for caching
        cache_data = [q.model_dump() for q in questions]
        await set_cached_result("quiz", content_hash, cache_data)
        
        return QuizResponse(hash=content_hash, questions=questions, cached=False)

    except (json.JSONDecodeError, ValueError) as e:
        logger.error(f"LLM did not return valid JSON array: {result_str} | Error: {e}")
        raise HTTPException(status_code=500, detail="Failed to generate valid quiz format from AI.")
    except Exception as e:
        logger.error(f"Unexpected error during quiz generation: {e}")
        raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")
