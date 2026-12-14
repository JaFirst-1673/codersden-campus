import React, { useRef } from 'react';
import { Button } from 'antd';
import { readGradingDraft } from '../utils/gradingDraft';
import './scoreboardGrading.css';

export function useScoreboardGradingFocus() {
    const origin = useRef(null);

    function rememberGradingOrigin(event) {
        const button = event.currentTarget;
        const panel = button.closest('.exam-scoreboard, .assignment-scoreboard');
        if (panel) origin.current = { button, panel, scrollTop: panel.scrollTop };
    }

    function restoreGradingOrigin() {
        const saved = origin.current;
        origin.current = null;
        if (!saved) return;
        requestAnimationFrame(() => {
            saved.panel.scrollTop = saved.scrollTop;
            if (saved.button.isConnected) saved.button.focus({ preventScroll: true });
        });
    }

    return { rememberGradingOrigin, restoreGradingOrigin };
}

export default function ScoreboardGradeButton({ type, taskId, studentId, name, published, onClick }) {
    const draft = !published && readGradingDraft(type, taskId, studentId);
    const label = published ? 'Xem bài' : draft ? 'Tiếp tục' : 'Chấm bài';
    return <Button className="scoreboard-grade-button" size="small" type="text"
        aria-label={`${label} của ${name}`} onClick={onClick}>{label}</Button>;
}
