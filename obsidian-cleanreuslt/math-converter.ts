const CODE_FENCE_RE = /^```[\s\S]*?^```[ \t]*$/gm;
const EXISTING_MATH_RE = /\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g;
const BLOCK_MATH_RE = /\$\$([\s\S]*?)\$\$/g;
const INLINE_MATH_RE = /\$([^$\n]+?)\$/g;
const ESCAPED_BLOCK_RE = /^[ \t]*(?<heading>#{1,6}[ \t]+)?\\\[[ \t]*\r?\n(?<body>.*?)[ \t]*\r?\n[ \t]*\\\][ \t]*$/gms;
const PLAIN_BLOCK_RE = /^[ \t]*(?<heading>#{1,6}[ \t]+)?\[[ \t]*\r?\n(?<body>.*?)[ \t]*\r?\n[ \t]*\][ \t]*$/gms;
const ESCAPED_BLOCK_SINGLE_RE = /^[ \t]*(?:#{1,6}[ \t]+)?\\\[(?<body>[^\n]+?)\\\][ \t]*$/gm;
const PLAIN_BLOCK_SINGLE_RE = /^[ \t]*(?:#{1,6}[ \t]+)?\[(?<body>[^\n]+?)\][ \t]*$/gm;
const ESCAPED_BLOCK_INLINE_RE = /\\\[(?<body>[^\n]+?)\\\]/g;
const ESCAPED_INLINE_RE = /\\\((?<body>[^\n]+?)\\\)/g;
const INLINE_PLACEHOLDER_RE = /@@I\d{6}@@/g;
const BLOCK_PLACEHOLDER_RE = /@@B\d{6}@@/g;
const PLACEHOLDER_RE = /(?:@@I\d{6}@@|@@B\d{6}@@)/g;
const MATH_SEGMENT_RE = /[A-Za-z0-9\\{}_^~|*/+=<,.()[\]\- Α-Ωα-ω∀-⋿←-⇿⁰-₟⊤−≤≥≈⇒]+/gu;
const HAN_RE = /[㐀-鿿]/u;
const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;
const NBSP_RE = /\u00A0/g;
const UNICODE_MATH_RE = /[Α-Ωα-ω∀-⋿←-⇿⁰-₟⊤−≤≥≈⇒]/u;
const MATH_COMMAND_RE = /\\[A-Za-z]+/;
const MATH_NEIGHBOR_RE = /[A-Za-z0-9_\\=[\]{}^+\-*/−]/;
const SECTION_LABEL_RE = /^\d+\.\s+[A-Za-z][A-Za-z\s]+$/;
const ROW_ENV_RE = /\\begin\{((?:array|cases|aligned|alignedat|gathered|split|(?:p|b|v|V)?matrix|smallmatrix))\}((?:\{[^{}]*\})?)([\s\S]*?)\\end\{\1\}/g;
const COMPACT_FORMULA_SPLIT_RE = /(?<=[A-Za-z0-9Α-Ωα-ω\]\)}])(?=(?:E|Var|Cov)\()/gu;

type BlockLineBreakMode = "hash";
type BlockJoinMode = "line-break" | "equals";

interface ConvertOptions {
    blockLineBreaks: BlockLineBreakMode;
}

const DEFAULT_CONVERT_OPTIONS: ConvertOptions = {
    blockLineBreaks: "hash",
};

const GREEK_TO_LATEX: Record<string, string> = {
    α: "\\alpha",
    β: "\\beta",
    γ: "\\gamma",
    δ: "\\delta",
    ε: "\\epsilon",
    θ: "\\theta",
    κ: "\\kappa",
    λ: "\\lambda",
    μ: "\\mu",
    π: "\\pi",
    ρ: "\\rho",
    σ: "\\sigma",
    τ: "\\tau",
    φ: "\\phi",
    ω: "\\omega",
    Γ: "\\Gamma",
    Δ: "\\Delta",
    Θ: "\\Theta",
    Λ: "\\Lambda",
    Π: "\\Pi",
    Σ: "\\Sigma",
    Φ: "\\Phi",
    Ω: "\\Omega",
};

class PlaceholderStore {
    private index = 0;
    private readonly values = new Map<string, string>();

    private lockWithPrefix(prefix: string, content: string): string {
        const marker = prefix === "MATH_BLOCK" ? "@@B" : "@@I";
        const key = `${marker}${String(this.index++).padStart(6, "0")}@@`;
        this.values.set(key, content);
        return key;
    }

    lock(content: string): string {
        return this.lockWithPrefix("MATH_FIX", content);
    }

    lockBlock(content: string): string {
        return this.lockWithPrefix("MATH_BLOCK", content);
    }

    restore(text: string): string {
        let restored = text;
        for (const [key, value] of this.values) {
            restored = restored.split(key).join(value);
        }
        return restored;
    }
}

function latexAtom(atom: string): string {
    return GREEK_TO_LATEX[atom] ?? atom;
}

function containsPlaceholder(text: string): boolean {
    return text.includes("@@I") || text.includes("@@B");
}

function normalizeMath(expr: string): string {
    return expr.replace(ZERO_WIDTH_RE, "").replace(NBSP_RE, " ").replace(/−/g, "-").trim();
}

function normalizeCompactFormulaBoundaries(text: string): string {
    return text.replace(COMPACT_FORMULA_SPLIT_RE, "\n");
}

function normalizeBlockMathPlacement(text: string): string {
    let out = text.replace(/^(.*\S)\s*(\$\$)/gm, (_match, before: string) => `${before}\n$$`);
    out = out.replace(/(\$\$)\s*(\S.+)$/gm, (_match, delimiter: string, after: string) => `${delimiter}\n${after}`);
    return out;
}

function replaceBlockLineBreaks(expr: string, options: ConvertOptions): string {
    const hashPlaceholder = "<MATH_HASH_ESC>";
    let out = expr.replace(/\\#/g, hashPlaceholder);
    out = out.replace(/[ \t]*#[ \t]*/g, "\n");
    out = out.replace(new RegExp(hashPlaceholder, "g"), "\\#");

    return out;
}

function normalizeRowEnvironmentBody(body: string): string {
    const rows = body
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

    if (rows.length === 0) {
        return "";
    }

    return rows
        .map((row, index) => {
            if (/\\\\\s*$/.test(row)) {
                return row.replace(/\s*$/, "");
            }

            if (/\\\s*$/.test(row)) {
                return row.replace(/\\\s*$/, "\\\\");
            }

            const normalizedRow = row;
            return index < rows.length - 1 ? `${normalizedRow} \\\\` : normalizedRow;
        })
        .join("\n");
}

function normalizeRowEnvironments(expr: string): string {
    return expr.replace(ROW_ENV_RE, (match, env, beginArgs, body) => {
        const normalizedBody = normalizeRowEnvironmentBody(body);
        return normalizedBody ? `\\begin{${env}}${beginArgs}\n${normalizedBody}\n\\end{${env}}` : match;
    });
}

function joinBlockSegments(expr: string, joinMode: BlockJoinMode): string {
    const chunks = expr
        .split(/\n{2,}/)
        .map((chunk) => chunk.trim())
        .filter((chunk) => chunk.length > 0);

    if (chunks.length <= 1) {
        return expr.trim();
    }

    return joinMode === "equals" ? chunks.join("\n=\n") : chunks.join("\n\n");
}

function normalizeBlockLayout(expr: string, options: ConvertOptions, joinMode: BlockJoinMode = "line-break"): string {
    let out = expr.replace(/\r\n?/g, "\n");
    out = replaceBlockLineBreaks(out, options);
    out = normalizeRowEnvironments(out);
    out = out.replace(/[ \t]+\n/g, "\n");
    out = out.replace(/\n[ \t]+/g, "\n");
    out = out.replace(/\n{3,}/g, "\n\n");
    out = joinBlockSegments(out, joinMode);
    return out.trim();
}

function normalizeBlockPlaceholderPlacement(text: string): string {
    let result = "";
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    BLOCK_PLACEHOLDER_RE.lastIndex = 0;

    while ((match = BLOCK_PLACEHOLDER_RE.exec(text)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        const beforeNeedsBreak = start > 0 && text[start - 1] !== "\n";
        const afterNeedsBreak = end < text.length && text[end] !== "\n";

        result += text.slice(lastIndex, start);
        if (beforeNeedsBreak) {
            result += "\n";
        }
        result += match[0];
        if (afterNeedsBreak) {
            result += "\n";
        }

        lastIndex = end;
    }

    result += text.slice(lastIndex);
    return result;
}

export function normalizeDirtyMarkdownLayout(text: string): string {
    let out = text.replace(/\r\n?/g, "\n");
    out = out.replace(/\s+---\s+(?=#{1,6}\s)/g, "\n");
    out = out.replace(/\s+---\s+/g, "\n");
    out = out.replace(/([^\n])\s+(#{1,6}\s+)/g, "$1\n$2");
    out = out.replace(/(\$\$)\s*(#{1,6}\s+)/g, "$1\n$2");
    out = out.replace(/^(#+\s*[^\n]*?)\s*(\$\$)/gm, (_match, heading: string) => `${heading}\n$$`);
    out = out.replace(/([^\nA-Za-z0-9\u0391-\u03A9\u03B1-\u03C9\\])\s+-\s+/g, "$1\n- ");
    out = out.replace(/([^\n])\s+(>{1,3}\s+)/g, "$1\n$2");
    out = out.replace(/([^\n#])\s+(\d+\.\s+)/g, "$1\n$2");
    out = normalizeCompactFormulaBoundaries(out);
    out = out.replace(/[ \t]+\n/g, "\n");
    out = out.replace(/\n{3,}/g, "\n\n");
    return out.trim();
}

function stripMarkdownDecorations(text: string): string {
    return text
        .trim()
        .replace(/^>\s*/, "")
        .replace(/^[-+*]\s+/, "")
        .replace(/^\*\*/, "")
        .replace(/\*\*$/, "")
        .replace(/^__/, "")
        .replace(/__$/, "")
        .replace(/^[*_`~]+/, "")
        .replace(/[*_`~]+$/, "")
        .trim();
}

function hasStrongMathCue(text: string): boolean {
    return (
        MATH_COMMAND_RE.test(text) ||
        /[=^_]/.test(text) ||
        UNICODE_MATH_RE.test(text) ||
        (/\d/.test(text) && /[A-Za-zΑ-Ωα-ω]/u.test(text))
    );
}

function translateMath(expr: string): string {
    let out = normalizeMath(expr);

    out = out.replace(/([A-Za-zΑ-Ωα-ω])\u0302/gu, (_, atom: string) => `\\hat{${latexAtom(atom)}}`);
    out = out.replace(/([A-Za-zΑ-Ωα-ω])\^(?=$|[\s=),.;:：，。])/gu, (_, atom: string) => `\\hat{${latexAtom(atom)}}`);
    out = out.replace(/([A-Za-zΑ-Ωα-ω])~(?=$|[\s=),.;:：，。])/gu, (_, atom: string) => `\\tilde{${latexAtom(atom)}}`);
    out = out.replace(/([Α-Ωα-ω])(\d+)(?=[A-Za-z\\[(\])\]}]|$)/gu, "$1^{$2}");
    out = out.replace(/⊤/g, "^\\top ");
    out = out.replace(/∣/g, "\\mid ");
    out = out.replace(/⇒/g, "\\Rightarrow ");
    out = out.replace(/→/g, "\\rightarrow ");
    out = out.replace(/≤/g, "\\le ");
    out = out.replace(/≥/g, "\\ge ");
    out = out.replace(/≈/g, "\\approx ");
    out = out.replace(/−/g, "-");

    for (const [char, latex] of Object.entries(GREEK_TO_LATEX)) {
        out = out.split(char).join(latex);
    }

    out = out.replace(/\|([^|\n]+)\|_([A-Za-z0-9]+)/g, "\\|$1\\|_$2");
    out = out.replace(/(?<!\\)%/g, "\\%");
    out = out.replace(/[ \t]{2,}/g, " ");

    return out.trim();
}

function isPlainEnglishPhrase(text: string): boolean {
    const stripped = stripMarkdownDecorations(text).replace(/\*/g, "").trim();
    const letterCount = (stripped.match(/[A-Za-z]/g) || []).length;
    if (letterCount < 2) {
        return false;
    }

    if (UNICODE_MATH_RE.test(stripped) || MATH_COMMAND_RE.test(stripped) || /[=^_]/.test(stripped)) {
        return false;
    }

    return /^[A-Za-z][A-Za-z0-9\s,.;:!?'"'/&()\-]*$/.test(stripped);
}

function looksLikeMath(text: string, allowAtomic = false, explicitDelimiter = false): boolean {
    const trimmed = normalizeMath(text);
    const hasOperand = /[A-Za-z0-9Α-Ωα-ω]/u.test(trimmed) || MATH_COMMAND_RE.test(trimmed);

    if (!trimmed || containsPlaceholder(trimmed) || isPlainEnglishPhrase(trimmed)) {
        return false;
    }

    if (!explicitDelimiter && HAN_RE.test(trimmed)) {
        return false;
    }

    if (MATH_COMMAND_RE.test(trimmed)) {
        return true;
    }

    if (/[=^_]/.test(trimmed) && hasOperand) {
        return true;
    }

    if (
        /[+*/]/.test(trimmed) &&
        hasOperand &&
        /(?:[A-Za-z0-9Α-Ωα-ω\\)\]}][+*/]|[+*/][A-Za-z0-9Α-Ωα-ω\\(\[{])/u.test(trimmed)
    ) {
        return true;
    }

    if (/[⊤∣≤≥≈⇒→]/u.test(trimmed)) {
        return true;
    }

    if (/\d/.test(trimmed) && /[A-Za-zΑ-Ωα-ω]/u.test(trimmed)) {
        return true;
    }

    if (UNICODE_MATH_RE.test(trimmed)) {
        return true;
    }

    if (allowAtomic && explicitDelimiter && hasOperand && !/\s/.test(trimmed)) {
        return true;
    }

    return allowAtomic && hasStrongMathCue(trimmed) && !/\s/.test(trimmed);
}

function formatInline(expr: string): string {
    return `$${translateMath(expr)}$`;
}

function formatBlock(expr: string, options: ConvertOptions, joinMode: BlockJoinMode = "line-break"): string {
    return `$$\n${normalizeBlockLayout(translateMath(expr), options, joinMode)}\n$$`;
}

function formatExistingBlock(expr: string, options: ConvertOptions): string {
    return `$$\n${normalizeBlockLayout(normalizeMath(expr), options)}\n$$`;
}

function replaceBlockDelimiters(text: string, store: PlaceholderStore, options: ConvertOptions): string {
    const replacer = (match: string, ...args: unknown[]) => {
        const groups = args[args.length - 1] as { body?: string; heading?: string } | undefined;
        const body = groups?.body ?? "";
        const joinMode: BlockJoinMode = groups?.heading ? "equals" : "line-break";
        return looksLikeMath(body, false, true) ? store.lockBlock(formatBlock(body, options, joinMode)) : match;
    };

    let converted = text.replace(ESCAPED_BLOCK_RE, replacer);
    converted = converted.replace(PLAIN_BLOCK_RE, replacer);
    return converted;
}

function replaceExistingBlockMath(text: string, store: PlaceholderStore, options: ConvertOptions): string {
    return text.replace(BLOCK_MATH_RE, (_match, body: string) => store.lockBlock(formatExistingBlock(body, options)));
}

function replaceExistingInlineMath(text: string, store: PlaceholderStore): string {
    return text.replace(INLINE_MATH_RE, (_match, body: string) => store.lock(`$${normalizeMath(body)}$`));
}

function replaceEscapedInlineBlocks(text: string, store: PlaceholderStore, options: ConvertOptions): string {
    return text.replace(ESCAPED_BLOCK_INLINE_RE, (match, ...args: unknown[]) => {
        const groups = args[args.length - 1] as { body?: string } | undefined;
        const body = groups?.body ?? "";
        return looksLikeMath(body, false, true) ? store.lock(formatInline(body)) : match;
    });
}

function replaceEscapedInlineMath(text: string, store: PlaceholderStore): string {
    return text.replace(ESCAPED_INLINE_RE, (match, ...args: unknown[]) => {
        const groups = args[args.length - 1] as { body?: string } | undefined;
        const body = groups?.body ?? "";
        return looksLikeMath(body, true, true) ? store.lock(formatInline(body)) : match;
    });
}

function replaceBalancedParenMath(text: string, store: PlaceholderStore): string {
    const lines = text.split(/\r?\n/);
    const converted = lines.map((line) => {
        let out = "";
        let index = 0;

        while (index < line.length) {
            if (line[index] !== "(") {
                out += line[index];
                index += 1;
                continue;
            }

            let depth = 0;
            let end = -1;
            for (let cursor = index; cursor < line.length; cursor += 1) {
                if (line[cursor] === "(") {
                    depth += 1;
                } else if (line[cursor] === ")") {
                    depth -= 1;
                    if (depth === 0) {
                        end = cursor;
                        break;
                    }
                }
            }

            if (end === -1) {
                out += line.slice(index);
                break;
            }

            const body = line.slice(index + 1, end);
            const prev = index > 0 ? line[index - 1] : "";
            const next = end + 1 < line.length ? line[end + 1] : "";
            const hasTightMathNeighbor = MATH_NEIGHBOR_RE.test(prev) || MATH_NEIGHBOR_RE.test(next);

            if (!hasTightMathNeighbor && looksLikeMath(body, true)) {
                out += store.lock(formatInline(body));
            } else {
                out += line.slice(index, end + 1);
            }
            index = end + 1;
        }

        return out;
    });

    return converted.join("\n");
}

function isBareMathLine(line: string): boolean {
    const trimmed = normalizeMath(line);
    if (!trimmed || containsPlaceholder(trimmed) || HAN_RE.test(trimmed)) {
        return false;
    }

    if (/^(?:[#>*-]|\d+\.)/.test(trimmed)) {
        return false;
    }

    return looksLikeMath(trimmed, false);
}

function replaceColonTailMath(line: string, store: PlaceholderStore): string {
    const match = /^(.*?[：:])([^㐀-鿿]+)$/.exec(line);
    if (!match) {
        return line;
    }

    const [, prefix, tail] = match;
    return looksLikeMath(tail, false) ? `${prefix}${store.lock(formatInline(tail))}` : line;
}

function replaceOutsidePlaceholders(text: string, replacer: (segment: string) => string): string {
    let result = "";
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    PLACEHOLDER_RE.lastIndex = 0;

    while ((match = PLACEHOLDER_RE.exec(text)) !== null) {
        result += replacer(text.slice(lastIndex, match.index));
        result += match[0];
        lastIndex = match.index + match[0].length;
    }

    result += replacer(text.slice(lastIndex));
    return result;
}

function wrapCoreSegment(segment: string, store: PlaceholderStore): string {
    const leading = segment.match(/^\s*/)?.[0] ?? "";
    const trailing = segment.match(/\s*$/)?.[0] ?? "";
    const core = segment.slice(leading.length, segment.length - trailing.length);

    if (!core || SECTION_LABEL_RE.test(core) || !looksLikeMath(core, false)) {
        return segment;
    }

    return `${leading}${store.lock(formatInline(core))}${trailing}`;
}

function wrapLooseInlineSegments(line: string, store: PlaceholderStore): string {
    return replaceOutsidePlaceholders(line, (segment) => {
        const colonAdjusted = replaceColonTailMath(segment, store);
        return colonAdjusted.replace(MATH_SEGMENT_RE, (candidate) => wrapCoreSegment(candidate, store));
    });
}

function collectBareMathBlock(lines: string[], start: number): { block: string; nextIndex: number } {
    const blockLines = [lines[start]];
    let nextIndex = start + 1;

    while (nextIndex < lines.length && isBareMathLine(lines[nextIndex])) {
        blockLines.push(lines[nextIndex]);
        nextIndex += 1;
    }

    return { block: blockLines.join("\n"), nextIndex };
}

function replaceLooseInlineMath(text: string, store: PlaceholderStore, options: ConvertOptions): string {
    const lines = text.split(/\r?\n/);
    const converted: string[] = [];

    for (let index = 0; index < lines.length; ) {
        if (isBareMathLine(lines[index])) {
            const { block, nextIndex } = collectBareMathBlock(lines, index);
            converted.push(store.lockBlock(formatBlock(block, options)));
            index = nextIndex;
            continue;
        }

        converted.push(wrapLooseInlineSegments(lines[index], store));
        index += 1;
    }

    return converted.join("\n");
}

export function convertMathText(text: string, options: ConvertOptions = DEFAULT_CONVERT_OPTIONS): string {
    const store = new PlaceholderStore();

    let working = text.replace(CODE_FENCE_RE, (block) => store.lock(block));
    working = normalizeBlockMathPlacement(working);
    working = replaceExistingBlockMath(working, store, options);
    working = replaceExistingInlineMath(working, store);
    working = normalizeCompactFormulaBoundaries(working);
    working = replaceBlockDelimiters(working, store, options);
    working = replaceEscapedInlineBlocks(working, store, options);
    working = normalizeBlockPlaceholderPlacement(working);
    working = replaceEscapedInlineMath(working, store);
    working = replaceBalancedParenMath(working, store);
    working = replaceLooseInlineMath(working, store, options);

    return store.restore(working).replace(ZERO_WIDTH_RE, "");
}

export function convertSample1Text(text: string): string {
    return convertMathText(text);
}

export function convertSample2Text(text: string): string {
    return convertMathText(text);
}

export function convertDirtyMathText(text: string): string {
    return convertMathText(normalizeDirtyMarkdownLayout(text), { blockLineBreaks: "hash" });
}

export function convertSample3Text(text: string): string {
    return convertDirtyMathText(text);
}
