import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { pdf } from '@react-pdf/renderer';
import { saveAs } from 'file-saver';
import PdfExportButton from './PdfExportButton';

jest.mock('file-saver', () => ({ saveAs: jest.fn() }));
jest.mock('@react-pdf/renderer', () => ({ pdf: jest.fn() }));

test('only generates the latest PDF on request and ignores a second click while busy', async () => {
    const loadDocument = jest.fn(async () => ({ default: () => null }));
    const blob = new Blob(['report']);
    pdf.mockReturnValue({ toBlob: async () => blob });
    const button = text => <PdfExportButton fileName="Lop.pdf" loadDocument={loadDocument} documentProps={{ text }} />;
    const { rerender } = render(button('Bản nháp'));
    rerender(button('Bản mới'));
    expect(loadDocument).not.toHaveBeenCalled();
    const download = screen.getByRole('button', { name: 'Xuất PDF' });
    fireEvent.click(download);
    fireEvent.click(download);
    await waitFor(() => expect(saveAs).toHaveBeenCalledWith(blob, 'Lop.pdf'));
    expect(loadDocument).toHaveBeenCalledTimes(1);
    expect(pdf).toHaveBeenCalledTimes(1);
    expect(pdf.mock.calls[0][0].props.text).toBe('Bản mới');
});
