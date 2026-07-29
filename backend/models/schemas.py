"""
Pydantic Schemas — models/schemas.py

Defines request and response models for all API endpoints.
"""

from typing import List, Dict, Optional, Any
from pydantic import BaseModel, Field


# ─── Requests ───

class ExtractRequest(BaseModel):
    text: str = Field(..., description="The extracted lecture text to summarize")


class QuizRequest(BaseModel):
    text: str = Field(..., description="The extracted lecture text")
    count: int = Field(10, ge=1, le=50, description="Number of questions to generate")


class ChatMessage(BaseModel):
    role: str = Field(..., description="Either 'user' or 'assistant'")
    content: str = Field(..., description="Message content")


class ChatRequest(BaseModel):
    text: str = Field(..., description="The extracted lecture text (context)")
    question: str = Field(..., description="The user's current question")
    history: List[ChatMessage] = Field(default_factory=list, description="Previous chat history")


# ─── Responses ───

# These match the JSON structure expected from the LLM

class KeyConcept(BaseModel):
    concept: str
    explanation: str
    importance: Optional[str] = None


class Formula(BaseModel):
    name: str
    formula: str
    when_to_use: str


class Definition(BaseModel):
    term: str
    definition: str


class Mnemonic(BaseModel):
    for_: str = Field(alias="for")
    mnemonic: str
    breakdown: str


class SummaryData(BaseModel):
    title: str
    key_concepts: List[KeyConcept] = []
    formulas: List[Formula] = []
    definitions: List[Definition] = []
    mnemonics: List[Mnemonic] = []
    exam_tips: List[str] = []


class ExtractResponse(BaseModel):
    hash: str
    summary: SummaryData
    cached: bool = False


class QuizQuestion(BaseModel):
    id: int
    question: str
    options: Dict[str, str]
    correct_answer: str
    explanation: str
    difficulty: str


class QuizResponse(BaseModel):
    hash: str
    questions: List[QuizQuestion]
    cached: bool = False


class ChatResponse(BaseModel):
    answer: str
