import {formatParts, combineFormats, allowsExternalWork} from './examFormats';
test('legacy and mixed formats preserve parts and allow external work only for files/links', () => {
    expect(formatParts('mc_essay')).toEqual(['mc','essay']);
    expect(formatParts('mc_file_upload_file_link')).toEqual(['mc','file_upload','file_link']);
    expect(combineFormats(['file_link','essay'])).toBe('essay_file_link');
    expect(allowsExternalWork({examFormat:'essay_code'})).toBe(false);
    expect(allowsExternalWork({examFormat:'essay_file_upload'})).toBe(true);
    expect(combineFormats(['mc','hkico'])).toBe('hkico');
});
