import React from 'react';
import {render,screen} from '@testing-library/react';
import LiveExamAnswers from './LiveExamAnswers';
const scriptScheme = 'javascript';
test('shows saved answers as text and updates without executing submitted content', () => {
    const {rerender} = render(<LiveExamAnswers student={{answers:{essayAnswers:['<script>bad()</script>'],fileLinkAnswer:`${scriptScheme}:bad()`}}} />);
    expect(screen.getByText('<script>bad()</script>')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    rerender(<LiveExamAnswers student={{answers:{essayAnswers:['Bản mới'],fileLinkAnswer:'https://example.org/work'},answersSavedAt:10000}} />);
    expect(screen.getByText('Bản mới')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('rel')).toContain('noopener');
});
