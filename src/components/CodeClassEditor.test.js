import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import CodeClassEditor from './CodeClassEditor';

jest.mock('./monacoSetup', () => ({
    __esModule: true, monaco: { editor: { defineTheme: jest.fn() } },
    default: ({value, onChange}) => <textarea aria-label="mock-editor" value={value} onChange={e=>onChange(e.target.value)} />,
}));

function Exercise({problem, disabled, readOnly}) {
    const [value,setValue]=useState({python:'print(2)'});
    return <><CodeClassEditor problem={problem} value={value} onChange={setValue} disabled={disabled} readOnly={readOnly}/>
        <output data-testid="submission">{JSON.stringify(value)}</output></>;
}
test('switches directly, keeps each draft and submits only the active language',()=>{
    render(<Exercise problem={{starterCodes:{cpp:'int main(){}'}}}/>);
    const code=screen.getByLabelText('mock-editor');
    fireEvent.change(code,{target:{value:'print(9)'}});
    fireEvent.click(screen.getByText('C++17'));
    expect(code).toHaveValue('int main(){}');
    fireEvent.change(code,{target:{value:'int main(){return 1;}'}});
    fireEvent.click(screen.getByText('Python 3'));
    expect(code).toHaveValue('print(9)');
    expect(screen.getByTestId('submission')).toHaveTextContent('{"python":"print(9)"}');
    fireEvent.click(screen.getByText('C++17'));
    expect(code).toHaveValue('int main(){return 1;}');
    expect(screen.getByTestId('submission')).toHaveTextContent('{"cpp":"int main(){return 1;}"}');
});
test('respects single-language exercises and locked submissions',()=>{
    const {rerender}=render(<Exercise problem={{languages:['python']}}/>);
    expect(screen.queryByText('C++17')).toBeNull();
    rerender(<Exercise disabled/>);
    expect(screen.getByText('C++17')).toBeDisabled();
    rerender(<Exercise readOnly/>);
    expect(screen.queryByText('C++17')).toBeNull();
    expect(screen.getByText('Python 3')).toBeDisabled();
});
test('locked C++ editor and teacher review use main.cpp even with a stale Python buffer',()=>{
    const props={problem:{languages:['cpp']},value:{python:'print(42)',cpp:'int main(){}'}};
    const {rerender}=render(<CodeClassEditor {...props}/>);
    expect(screen.getByText('C++17')).toBeDisabled();
    expect(screen.queryByText('Python 3')).toBeNull();
    expect(screen.getByLabelText('mock-editor')).toHaveValue('int main(){}');
    rerender(<CodeClassEditor {...props} readOnly/>);
    expect(screen.getByText('main.cpp')).toBeInTheDocument();
    expect(screen.queryByText('main.py')).toBeNull();
    expect(screen.getByLabelText('mock-editor')).toHaveValue('int main(){}');
});
