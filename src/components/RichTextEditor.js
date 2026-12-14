import React, { useLayoutEffect, useRef, useState } from 'react';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import '../styles/lightPages.css';
import './richTextEditor.css';

const controls = [
    ['undo', 'Hoàn tác', '↶'], ['redo', 'Làm lại', '↷'],
    ['bold', 'In đậm', 'B'], ['italic', 'In nghiêng', 'I'],
    ['underline', 'Gạch chân', 'U'], ['strikeThrough', 'Gạch ngang', 'S', 'strikethrough'],
    ['insertUnorderedList', 'Danh sách dấu đầu dòng', '• Danh sách', 'bullist'],
    ['insertOrderedList', 'Danh sách đánh số', '1. Danh sách', 'numlist'],
];
const extraControls = [
    ['justifyLeft', 'Căn trái', 'Căn trái'], ['justifyCenter', 'Căn giữa', 'Căn giữa'],
    ['justifyRight', 'Căn phải', 'Căn phải'], ['outdent', 'Giảm thụt lề', 'Giảm lề'],
    ['indent', 'Tăng thụt lề', 'Tăng lề'], ['unlink', 'Bỏ liên kết', 'Bỏ liên kết'],
    ['removeFormat', 'Xóa định dạng', 'Xóa định dạng'],
];
const palette = [['#18243b', 'Đen'], ['#1d4ed8', 'Xanh dương'], ['#166534', 'Xanh lá'], ['#b91c1c', 'Đỏ'],
    ['#7c3aed', 'Tím'], ['#fde68a', 'Vàng nhạt'], ['#dbeafe', 'Xanh nhạt'], ['#ffffff', 'Trắng']];

function editableText(root) {
    return root.innerText ?? root.textContent ?? '';
}

function usableLink(value) {
    const link = value.trim();
    if (!link) return null;
    try {
        const url = new URL(link, document.baseURI);
        return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol) ? link : null;
    } catch {
        return null;
    }
}

export default function RichTextEditor({
    value = '', onChange, placeholder, disabled = false, style, ariaLabel, toolbar, height = 280,
    compact = false,
    id, 'aria-describedby': describedBy, 'aria-invalid': invalid, 'aria-required': required,
}) {
    const editorRef = useRef(null);
    const rangeRef = useRef(null);
    const lastHtml = useRef(null);
    const composing = useRef(false);
    const [wordCount, setWordCount] = useState(0);
    const [empty, setEmpty] = useState(true);
    const [expanded, setExpanded] = useState(false);
    const [insert, setInsert] = useState('');
    const [link, setLink] = useState('');
    const [linkText, setLinkText] = useState('');
    const [size, setSize] = useState({ rows: 2, columns: 2 });
    const [notice, setNotice] = useState('');
    const [inTable, setInTable] = useState(false);

    const tokens = toolbar ? new Set(toolbar.split(/[\s|]+/)) : null;
    const enabled = token => !tokens || tokens.has(token);
    const updateMetrics = root => {
        const count = editableText(root).match(/\S+/gu)?.length || 0;
        setWordCount(count);
        setEmpty(count === 0 && !root.querySelector('img,table,hr'));
    };

    useLayoutEffect(() => {
        const incoming = typeof value === 'string' ? value : '';
        if (incoming === lastHtml.current) return;
        const editor = editorRef.current;
        const safe = sanitizeRichHtml(incoming);
        if (safe !== sanitizeRichHtml(editor.innerHTML)) {
            editor.innerHTML = safe;
            rangeRef.current = null;
            setInTable(false);
        }
        lastHtml.current = incoming;
        updateMetrics(editor);
    }, [value]);

    function selectedCell(range) {
        const start = range?.startContainer;
        const cell = (start?.nodeType === Node.ELEMENT_NODE ? start : start?.parentElement)?.closest('td,th');
        return cell && editorRef.current?.contains(cell) ? cell : null;
    }

    function rememberSelection() {
        const selection = window.getSelection();
        if (!selection?.rangeCount) return;
        const range = selection.getRangeAt(0);
        if (!editorRef.current?.contains(range.commonAncestorContainer)) return;
        rangeRef.current = range.cloneRange();
        setInTable(Boolean(selectedCell(range)));
    }

    function restoreSelection() {
        const editor = editorRef.current;
        editor.focus({ preventScroll: true });
        const selection = window.getSelection();
        if (!selection) return null;
        let range = rangeRef.current;
        if (!range || !editor.contains(range.commonAncestorContainer)) {
            range = document.createRange();
            range.selectNodeContents(editor);
            range.collapse(false);
        }
        selection.removeAllRanges();
        selection.addRange(range);
        return selection;
    }

    function commit() {
        if (disabled || composing.current) return;
        const root = editorRef.current;
        const html = editableText(root).trim() || root.querySelector('img,table,hr') ? sanitizeRichHtml(root.innerHTML) : '';
        updateMetrics(root);
        rememberSelection();
        if (html === lastHtml.current) return;
        lastHtml.current = html;
        onChange?.(html);
    }

    function command(action, argument) {
        if (disabled) return false;
        restoreSelection();
        const handled = document.execCommand?.(action, false, argument);
        commit();
        return Boolean(handled);
    }

    function insertHtml(html) {
        if (!html || disabled || command('insertHTML', html)) return;
        const selection = restoreSelection();
        if (!selection?.rangeCount) return;
        const range = selection.getRangeAt(0);
        const fragment = range.createContextualFragment(html);
        const end = fragment.lastChild;
        range.deleteContents();
        range.insertNode(fragment);
        if (end) {
            range.setStartAfter(end);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
        }
        commit();
    }

    function paste(event) {
        event.preventDefault();
        if (disabled) return;
        rememberSelection();
        const source = event.clipboardData;
        const html = sanitizeRichHtml(source.getData('text/html'));
        if (html) { insertHtml(html); return; }
        const text = source.getData('text/plain');
        if (!text) return;
        const span = document.createElement('span');
        span.textContent = text;
        insertHtml(span.innerHTML.replace(/\r\n?|\n/g, '<br>'));
    }

    function openInsert(type) {
        setNotice('');
        setInsert(type);
        if (type === 'link') {
            setLink('');
            setLinkText(rangeRef.current?.toString() || '');
        }
    }

    function addLink() {
        const url = usableLink(link);
        if (!url) { setNotice('Nhập liên kết hợp lệ, ví dụ https://example.com.'); return; }
        const anchor = document.createElement('a');
        anchor.setAttribute('href', url);
        anchor.textContent = linkText.trim() || url;
        insertHtml(anchor.outerHTML);
        setInsert('');
        setNotice('');
    }

    function addTable() {
        const rows = Number(size.rows), columns = Number(size.columns);
        if (![rows, columns].every(count => Number.isInteger(count) && count >= 1 && count <= 12)) {
            setNotice('Số hàng và cột phải từ 1 đến 12.');
            return;
        }
        const table = document.createElement('table');
        for (let index = 0; index < rows; index += 1) {
            const row = table.insertRow();
            for (let column = 0; column < columns; column += 1) row.insertCell().append(document.createElement('br'));
        }
        insertHtml(table.outerHTML + '<p><br></p>');
        setInsert('');
        setNotice('');
    }

    function editTable(action) {
        const cell = selectedCell(rangeRef.current);
        const row = cell?.parentElement;
        const table = cell?.closest('table');
        if (!table || !row) return;
        const copy = table.cloneNode(true);
        const rows = Array.from(copy.rows);
        const column = cell.cellIndex;
        if (rows.some(item => Array.from(item.cells).some(entry => entry.colSpan !== 1 || entry.rowSpan !== 1))
            || rows.some(item => item.cells.length !== rows[0].cells.length)) {
            setNotice('Bảng có ô gộp hoặc số cột khác nhau. Bạn vẫn có thể sửa nội dung từng ô.');
            return;
        }
        const rowIndex = row.rowIndex;
        if (action === 'row-add') {
            const added = rows[rowIndex].parentElement.insertRow(rows[rowIndex].sectionRowIndex + 1);
            for (let i = 0; i < row.cells.length; i += 1) added.insertCell().append(document.createElement('br'));
        } else if (action === 'column-add') {
            rows.forEach(item => {
                const added = document.createElement(item.cells[column].tagName);
                added.append(document.createElement('br'));
                item.cells[column].after(added);
            });
        } else if (action === 'row-delete' && rows.length > 1) copy.deleteRow(rowIndex);
        else if (action === 'column-delete' && row.cells.length > 1) rows.forEach(item => item.deleteCell(column));
        else return;

        const selection = document.createRange();
        selection.selectNode(table);
        rangeRef.current = selection;
        insertHtml(sanitizeRichHtml(copy.outerHTML));
        setNotice('');
    }

    const button = ([action, label, text]) => <button type="button" key={action} title={label} aria-label={label}
        data-action={action} onClick={() => command(action)}>{text}</button>;
    const select = (label, options, apply) => <select aria-label={label} title={label} value=""
        onChange={event => apply(event.target.value)}>
        <option value="" disabled>{label}</option>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>;
    const showExtra = ['blocks', 'fontsize', 'forecolor', 'backcolor', 'blockquote', 'codesample', ...extraControls.map(([name]) => name)].some(enabled);
    const collapsed = compact && !expanded;
    const expandButton = !disabled && enabled('fullscreen') && <button type="button"
        className="native-rich-expand" aria-expanded={expanded}
        onClick={() => {
            if (compact) {
                setInsert('');
                setNotice('');
                restoreSelection();
            }
            setExpanded(state => !state);
        }}>{expanded ? 'Thu gọn' : 'Mở rộng'}</button>;

    return <div className={compact ? 'native-rich-editor native-rich-editor--compact' : 'native-rich-editor'}
        data-expanded={compact ? expanded : undefined} style={style}>
        {!disabled && !collapsed && <div className="native-rich-toolbar" role="toolbar" aria-label="Định dạng văn bản"
            onMouseDown={event => {
                rememberSelection();
                if (event.target.closest('button')) event.preventDefault();
            }}>
            <div className="native-rich-tools">
                {controls.filter(([action, , , token]) => enabled(token || action)).map(button)}
                {enabled('link') && <button type="button" aria-expanded={insert === 'link'} onClick={() => openInsert('link')}>Liên kết</button>}
                {enabled('table') && <button type="button" aria-expanded={insert === 'table'} onClick={() => openInsert('table')}>Bảng</button>}
                {expandButton}
            </div>
            {showExtra && <details className="native-rich-extra">
                <summary>Định dạng thêm</summary>
                <div className="native-rich-tools">
                    {enabled('blocks') && select('Kiểu đoạn', [['p', 'Văn bản'], ['h2', 'Tiêu đề 2'], ['h3', 'Tiêu đề 3'], ['h4', 'Tiêu đề 4']], tag => command('formatBlock', tag))}
                    {enabled('fontsize') && select('Cỡ chữ', [['2', 'Nhỏ'], ['3', 'Vừa'], ['4', 'Lớn'], ['5', 'Rất lớn']], font => command('fontSize', font))}
                    {enabled('forecolor') && select('Màu chữ', palette, paint => command('foreColor', paint))}
                    {enabled('backcolor') && select('Màu nền chữ', palette, paint => {
                        if (!command('hiliteColor', paint)) command('backColor', paint);
                    })}
                    {extraControls.filter(([action]) => enabled(({ justifyLeft: 'alignleft', justifyCenter: 'aligncenter', justifyRight: 'alignright', removeFormat: 'removeformat' })[action] || action)).map(button)}
                    {enabled('blockquote') && <button type="button" onClick={() => command('formatBlock', 'blockquote')}>Trích dẫn</button>}
                    {enabled('codesample') && <button type="button" onClick={() => command('formatBlock', 'pre')}>Khối mã</button>}
                    {enabled('table') && inTable && [
                        ['row-add', 'Thêm hàng'], ['column-add', 'Thêm cột'],
                        ['row-delete', 'Xóa hàng'], ['column-delete', 'Xóa cột'],
                    ].map(([action, label]) => <button type="button" key={action} onClick={() => editTable(action)}>{label}</button>)}
                </div>
            </details>}
        </div>}
        {!disabled && insert && <div className="native-rich-insert" role="group" onKeyDown={event => {
                if (event.key === 'Enter' && event.target.tagName === 'INPUT') {
                    event.preventDefault();
                    if (insert === 'link') addLink();
                    else addTable();
                }
            }} aria-label={insert === 'link' ? 'Chèn liên kết' : 'Chèn bảng'}>
            {insert === 'link' ? <>
                <label>Địa chỉ liên kết<input type="text" inputMode="url" value={link} onChange={event => setLink(event.target.value)} /></label>
                <label>Văn bản hiển thị<input type="text" value={linkText} onChange={event => setLinkText(event.target.value)} /></label>
            </> : <>
                <label>Số hàng<input type="number" min="1" max="12" value={size.rows} onChange={event => setSize({ ...size, rows: event.target.value })} /></label>
                <label>Số cột<input type="number" min="1" max="12" value={size.columns} onChange={event => setSize({ ...size, columns: event.target.value })} /></label>
            </>}
            <button type="button" onClick={insert === 'link' ? addLink : addTable}>Chèn</button>
            <button type="button" onClick={() => { setInsert(''); setNotice(''); restoreSelection(); }}>Hủy</button>
        </div>}
        {!disabled && notice && <div className="native-rich-insert"><p role="alert">{notice}</p></div>}
        <div ref={editorRef} id={id} className="native-rich-input" role="textbox" aria-multiline="true"
            aria-label={ariaLabel || placeholder || 'Nội dung soạn thảo'} aria-readonly={disabled}
            aria-describedby={describedBy} aria-invalid={invalid} aria-required={required} aria-placeholder={placeholder}
            data-placeholder={placeholder} data-empty={empty}
            contentEditable={!disabled} suppressContentEditableWarning spellCheck
            style={compact ? undefined : { minHeight: expanded ? `max(${height}px, 58dvh)` : height }}
            onInput={commit} onMouseUp={rememberSelection} onKeyUp={rememberSelection} onBlur={rememberSelection}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={() => { composing.current = false; commit(); }}
            onPaste={paste} onDrop={event => event.preventDefault()} />
        {collapsed && expandButton}
        {!collapsed && wordCount > 0 && <div className="native-rich-count">{wordCount} từ</div>}
    </div>;
}
