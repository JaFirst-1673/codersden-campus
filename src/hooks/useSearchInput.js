import { useCallback, useEffect, useRef, useState } from 'react';

export function isComposingInput(event) {
    const native = event.nativeEvent || event;
    return native.isComposing || native.keyCode === 229;
}

/** Keep the visible value current while delaying filtering until the IME commits. */
export function useSearchInput({ value, onQueryChange } = {}) {
    const [text, setText] = useState(value ?? '');
    const [localQuery, setLocalQuery] = useState('');
    const query = value ?? localQuery;
    const composing = useRef(false);

    useEffect(() => {
        if (value !== undefined && !composing.current) setText(value);
    }, [value]);

    const update = useCallback(next => {
        setText(next);
        if (onQueryChange) onQueryChange(next);
        else setLocalQuery(next);
    }, [onQueryChange]);
    const clear = useCallback(() => update(''), [update]);

    return {
        query, composing, clear,
        inputProps: {
            value: text,
            onChange: event => {
                const value = event.target.value;
                if (composing.current || isComposingInput(event)) setText(value);
                else update(value);
            },
            onCompositionStart: () => { composing.current = true; },
            onCompositionEnd: event => {
                composing.current = false;
                update(event.target.value);
            },
        },
    };
}
