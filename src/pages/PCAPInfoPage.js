import React from 'react';
import { Button } from 'antd';
import { ArrowRightOutlined, DownOutlined, ExportOutlined } from '@ant-design/icons';
import {
    BookOutlined, ClockCircleOutlined, FileTextOutlined, SafetyCertificateOutlined,
} from '../theme/outlinedIcons';
import { Link } from 'react-router-dom';
import PcapModuleIcon from '../components/PcapModuleIcon';
import { PCAP_MODULES } from '../utils/learningObjectives';
import '../styles/pcapLearning.css';

const SYLLABUS_DATA = [
    {
        module: 'Section 1', titleVi: 'Modules and Packages', titleEn: 'Modules and Packages', weight: 12, items: 6,
        objectives: [
            {
                title: 'PCAP-31-03 1.1 – Import and use modules and packages',
                bullets: [
                    'import variants: import, from ... import, import as, from ... import *',
                    'advanced qualifying for nested modules',
                    'the dir() function',
                    'the sys.path variable'
                ]
            },
            {
                title: 'PCAP-31-03 1.2 – Perform evaluations using the math module',
                bullets: ['functions: ceil(), floor(), trunc(), factorial(), hypot(), sqrt()']
            },
            {
                title: 'PCAP-31-03 1.3 – Generate random values using the random module',
                bullets: ['functions: random(), seed(), choice(), sample()']
            },
            {
                title: 'PCAP-31-03 1.4 – Discover host platform properties using the platform module',
                bullets: ['functions: platform(), machine(), processor(), system(), version(), python_implementation(), python_version_tuple()']
            },
            {
                title: 'PCAP-31-03 1.5 – Create and use user-defined modules and packages',
                bullets: [
                    'idea and rationale',
                    'the __pycache__ directory',
                    'the __name__ variable',
                    'public and private variables',
                    'the __init__.py file',
                    'searching for/through modules/packages',
                    'nested packages vs. directory trees'
                ]
            }
        ]
    },
    {
        module: 'Section 2', titleVi: 'Exception Handling', titleEn: 'Exceptions', weight: 14, items: 5,
        objectives: [
            {
                title: 'PCAP-31-03 2.1 – Handle errors using Python-defined exceptions',
                bullets: [
                    'try / except, ordering except branches, except ... as, grouped exceptions',
                    'the hierarchy of exceptions',
                    'raise, raise ex; assert',
                    'exception classes and the args property',
                    'else and finally in exception handling'
                ]
            },
            {
                title: 'PCAP-31-03 2.2 – Extend the exceptions hierarchy with self-defined exceptions',
                bullets: [
                    'defining custom exceptions',
                    'using and integrating custom exceptions into existing hierarchies'
                ]
            }
        ]
    },
    {
        module: 'Section 3', titleVi: 'String Processing', titleEn: 'Strings', weight: 18, items: 8,
        objectives: [
            {
                title: 'PCAP-31-03 3.1 – Understand machine representation of characters',
                bullets: ['encoding standards: ASCII, Unicode, UTF-8; code points; escape sequences']
            },
            {
                title: 'PCAP-31-03 3.2 – Operate on strings',
                bullets: [
                    'functions: ord(), chr()',
                    'indexing, slicing, immutability',
                    'iteration, concatenation, repetition, comparisons',
                    'membership operators: in, not in'
                ]
            },
            {
                title: 'PCAP-31-03 3.3 – Employ built-in string methods',
                bullets: [
                    'methods: .isxxx(), .join(), .split(), .strip(), .index(), .find(), .rfind()',
                    'functions: sorted() (ordering strings)'
                ]
            }
        ]
    },
    {
        module: 'Section 4', titleVi: 'Object-Oriented Programming (OOP)', titleEn: 'Object-Oriented Programming', weight: 34, items: 12,
        objectives: [
            {
                title: 'PCAP-31-03 4.1 – Understand the object-oriented approach',
                bullets: [
                    'class, object, property, method, encapsulation, inheritance, superclass/subclass',
                    'identifying class components'
                ]
            },
            {
                title: 'PCAP-31-03 4.2 – Employ class and object properties',
                bullets: [
                    'instance vs. class variables (declaration/initialization)',
                    'the __dict__ property (objects vs. classes)',
                    'private components (instances vs. classes) and name mangling'
                ]
            },
            {
                title: 'PCAP-31-03 4.3 – Equip a class with methods',
                bullets: [
                    'declaring and using methods',
                    'the self parameter'
                ]
            },
            {
                title: 'PCAP-31-03 4.4 – Discover the class structure',
                bullets: [
                    'introspection and hasattr() (objects vs. classes)',
                    'properties: __name__, __module__, __bases__'
                ]
            },
            {
                title: 'PCAP-31-03 4.5 – Build a class hierarchy using inheritance',
                bullets: [
                    'single and multiple inheritance',
                    'functions/operators: isinstance(), overriding, is / is not',
                    'polymorphism, overriding __str__(), diamond problems'
                ]
            },
            {
                title: 'PCAP-31-03 4.6 – Construct and initialize objects',
                bullets: ['declaring and invoking constructors']
            }
        ]
    },
    {
        module: 'Section 5', titleVi: 'Miscellaneous (List Comprehensions, Lambdas, Closures, I/O)', titleEn: 'Miscellaneous', weight: 22, items: 9,
        objectives: [
            {
                title: 'PCAP-31-03 5.1 – Build complex lists using list comprehensions',
                bullets: ['conditions with if; nested comprehensions']
            },
            {
                title: 'PCAP-31-03 5.2 – Embed lambda functions into code',
                bullets: [
                    'defining and using lambdas',
                    'user-defined functions taking lambdas as arguments',
                    'functions: map(), filter()'
                ]
            },
            {
                title: 'PCAP-31-03 5.3 – Define and use closures',
                bullets: ['meaning and rationale; defining and using closures']
            },
            {
                title: 'PCAP-31-03 5.4 – Understand basic input/output terminology',
                bullets: ['I/O modes; predefined streams; handles vs. streams; text vs. binary modes']
            },
            {
                title: 'PCAP-31-03 5.5 – Perform input/output operations',
                bullets: [
                    'open(); errno and its values',
                    'functions/methods: close(), .read(), .write(), .readline(), readlines()',
                    'using bytearray as an input/output buffer'
                ]
            }
        ]
    }
];
const specs = [
    ['Mã bài thi', 'PCAP-31-03'],
    ['Điều kiện dự thi', 'Không bắt buộc có chứng chỉ trước. Python Institute khuyến nghị nắm kiến thức tương đương PCEP.'],
    ['Hình thức', 'Câu hỏi chọn một hoặc nhiều đáp án, câu hỏi tương tác và câu hỏi theo tình huống.'],
    ['Thời gian hướng dẫn', '10 phút, ngoài thời gian làm bài.'],
    ['Kênh dự thi', 'Pearson VUE, OnVUE hoặc TestNow.'],
];

export default function PCAPInfoPage() {
    return (
        <div className="pcap-learning pcap-certificate-overview">
            <section className="pcap-panel pcap-overview" aria-labelledby="pcap-overview-title">
                <div>
                    <span className="pcap-reader-kicker pcap-overview-kicker"><SafetyCertificateOutlined aria-hidden="true" /> Python Institute · PCAP-31-03</span>
                    <h2 className="pcap-overview-title" id="pcap-overview-title">Chứng chỉ Python PCAP</h2>
                    <p className="pcap-overview-copy">
                        Ôn theo 5 học phần, từ mô-đun và xử lý ngoại lệ đến lập trình hướng đối tượng. Luyện câu hỏi theo chủ đề rồi làm đề thi thử có tính giờ.
                    </p>
                    <div className="pcap-actions">
                        <Link to="/pcap-practice" className="pcap-action-link pcap-primary-link">
                            Bắt đầu luyện tập <ArrowRightOutlined />
                        </Link>
                        <Link to="/pcap-theory" className="pcap-action-link">
                            <BookOutlined /> Đọc tài liệu
                        </Link>
                    </div>
                </div>
                <dl className="pcap-key-facts">
                    <div><dt><FileTextOutlined aria-hidden="true" /> Số câu hỏi</dt><dd>40</dd></div>
                    <div><dt><ClockCircleOutlined aria-hidden="true" /> Thời gian thi</dt><dd>65 <small>phút</small></dd></div>
                    <div><dt><SafetyCertificateOutlined aria-hidden="true" /> Điểm đạt</dt><dd>70%</dd></div>
                </dl>
            </section>

            <section className="pcap-panel" aria-labelledby="pcap-topics-title">
                <div className="pcap-panel-heading">
                    <h2 id="pcap-topics-title">Nội dung ôn tập</h2>
                    <p>Mở từng học phần để xem mục tiêu và tỷ trọng trong đề.</p>
                </div>
                <div className="pcap-topic-list">
                    {SYLLABUS_DATA.map((module, index) => (
                        <details className="pcap-topic" data-pcap-module={index + 1} key={module.module}>
                            <summary>
                                <PcapModuleIcon module={index + 1} />
                                <span>
                                    <span className="pcap-topic-title">{PCAP_MODULES[index].titleVi}</span>
                                    <span className="pcap-topic-caption">Học phần {index + 1} · {module.items} câu
                                        <span className="pcap-topic-weight-mobile"> · {module.weight}% đề thi</span>
                                    </span>
                                </span>
                                <span className="pcap-topic-weight">
                                    {module.weight}% đề thi
                                    <span className="pcap-topic-track" aria-hidden="true"><span style={{ width: `${module.weight}%` }} /></span>
                                </span>
                                <DownOutlined className="pcap-chevron" />
                            </summary>
                            <div className="pcap-topic-body">
                                {module.objectives.map(objective => (
                                    <details className="pcap-objective" key={objective.title}>
                                        <summary>{objective.title}<DownOutlined className="pcap-chevron" /></summary>
                                        <ul>{objective.bullets.map(bullet => <li key={bullet}>{bullet}</li>)}</ul>
                                    </details>
                                ))}
                            </div>
                        </details>
                    ))}
                </div>
            </section>

            <section className="pcap-panel" aria-labelledby="pcap-spec-title">
                <div className="pcap-panel-heading"><h2 id="pcap-spec-title">Thông tin kỳ thi</h2></div>
                <dl className="pcap-spec-grid">
                    {specs.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>
                <Button href="https://pythoninstitute.org/pcap-31-03" target="_blank" rel="noreferrer" icon={<ExportOutlined />}>
                    Xem thông tin PCAP-31-03 từ Python Institute
                </Button>
            </section>
        </div>
    );
}
