from sqlalchemy import Column, Integer, String, DateTime, Text, Date, JSON
from datetime import datetime
from ..core.database import Base


class GramSabhaMeeting(Base):
    """Gram Sabha meeting record: agenda, decisions and action items."""

    __tablename__ = "gram_sabha_meetings"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(300), nullable=False)
    meeting_date = Column(Date, nullable=False)
    status = Column(String(20), default="Scheduled")
    agenda = Column(JSON, default=list)
    decisions = Column(Text, nullable=True)
    action_items = Column(JSON, default=list)
    created_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
