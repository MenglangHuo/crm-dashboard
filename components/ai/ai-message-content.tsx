"use client";

import type { RagCitation } from "@/lib/api/ai-agent";
import { cn } from "@/lib/utils";
import React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";

const SANITIZE_SCHEMA = {
	...defaultSchema,
	tagNames: [
		...(defaultSchema.tagNames ?? []),
		"details",
		"summary",
		"mark",
		"u",
		"figure",
		"figcaption",
	],
	attributes: {
		...defaultSchema.attributes,
		a: ["href", "title", "target", "rel"],
		td: ["align", "colSpan", "rowSpan"],
		th: ["align", "colSpan", "rowSpan", "scope"],
		code: ["className"],
	},
};

function cleanLatexText(expr: string): string {
	let cleaned = expr.trim();
	// Convert \frac{a}{b} -> (a / b)
	cleaned = cleaned.replace(
		/\\frac\{([^{}]+)\}\{([^{}]+)\}/g,
		"($1 / $2)",
	);
	// Unwrap \text{...}, \mathbf{...}, \mathrm{...}
	cleaned = cleaned.replace(/\\(?:text|mathbf|mathrm|textbf|mathit)\{([^{}]*)\}/g, "$1");
	// Replace common LaTeX operators with readable symbols
	cleaned = cleaned
		.replace(/\\times/g, "×")
		.replace(/\\div/g, "÷")
		.replace(/\\cdot/g, "·")
		.replace(/\\le(?:q)?/g, "≤")
		.replace(/\\ge(?:q)?/g, "≥")
		.replace(/\\neq?/g, "≠")
		.replace(/\\approx/g, "≈")
		.replace(/\\pm/g, "±")
		.replace(/\\to|\\rightarrow|\\longrightarrow/g, "→")
		.replace(/\\sum/g, "SUM")
		.replace(/\\%/g, "%")
		.replace(/\\\$/g, "$")
		.replace(/\\\\/g, " ")
		.replace(/\s{2,}/g, " ")
		.trim();
	return cleaned;
}

export function normalizeAgentContent(raw: string, citations?: RagCitation[]): string {
	let text = raw ?? "";

	// Unwrap standalone ```html ... ``` template responses so safe HTML renders directly
	const htmlFenceMatch = text.match(/^\s*```html\s*\n([\s\S]*?)\n```\s*$/i);
	if (htmlFenceMatch?.[1]) {
		text = htmlFenceMatch[1].trim();
	}

	// Format block $$...$$ and \[...\] math into clean code/callout lines
	text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_m, inner: string) => {
		const cleaned = cleanLatexText(inner);
		return cleaned ? `\n> \`${cleaned}\`\n` : "";
	});
	text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => {
		const cleaned = cleanLatexText(inner);
		return cleaned ? `\n> \`${cleaned}\`\n` : "";
	});

	// Format inline $...$ (when containing LaTeX commands like \text, \times) or \(...\)
	text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner: string) => `\`${cleanLatexText(inner)}\``);
	text = text.replace(/\$([^$\n]*\\[a-zA-Z]+[^$\n]*)\$/g, (_m, inner: string) => {
		return `\`${cleanLatexText(inner)}\``;
	});

	// Replace single or comma-separated [doc:<uuid>#chunkIndex=N, ...] tokens with readable citations
	const titleByDocId = new Map<string, string>();
	for (const cit of citations ?? []) {
		const rawTitle = cit.documentTitle || cit.title;
		if (cit.documentId && rawTitle) {
			const cleanTitle = rawTitle
				.replace(/\.(pdf|docx?|txt|md)$/i, "")
				.replace(/^\d+[-_\s]*/, "")
				.replace(/[-_]+/g, " ")
				.trim();
			if (cleanTitle) {
				titleByDocId.set(cit.documentId.toLowerCase(), cleanTitle);
			}
		}
	}
	text = text.replace(
		/[\[(]\s*doc:[0-9a-fA-F-]{8,}[^\])\r\n]*[\])]/gi,
		(cluster: string) => {
			const sectionsByTitle = new Map<string, Set<number>>();
			let lastTitle = "Company Policy";
			for (const part of cluster.slice(1, -1).split(/[,;]/)) {
				const docMatch = part.match(/doc:([0-9a-fA-F-]{8,})(?:#(?:chunkIndex=)?(\d+))?/i);
				if (docMatch) {
					const docId = docMatch[1].toLowerCase();
					lastTitle = titleByDocId.get(docId) || "Company Policy";
					if (!sectionsByTitle.has(lastTitle)) {
						sectionsByTitle.set(lastTitle, new Set());
					}
					if (docMatch[2]) {
						sectionsByTitle.get(lastTitle)!.add(Number(docMatch[2]) + 1);
					}
				} else {
					const chunkOnly = part.match(/#(?:chunkIndex=)?(\d+)/i);
					if (chunkOnly) {
						if (!sectionsByTitle.has(lastTitle)) {
							sectionsByTitle.set(lastTitle, new Set());
						}
						sectionsByTitle.get(lastTitle)!.add(Number(chunkOnly[1]) + 1);
					}
				}
			}
			if (sectionsByTitle.size === 0) {
				return "*(Company Policy)*";
			}
			const rendered: string[] = [];
			for (const [docTitle, secSet] of sectionsByTitle.entries()) {
				const sorted = Array.from(secSet).sort((a, b) => a - b);
				if (sorted.length === 0) {
					rendered.push(docTitle);
				} else if (sorted.length === 1) {
					rendered.push(`${docTitle} §${sorted[0]}`);
				} else {
					const contiguous = sorted.every((val, i) => i === 0 || val === sorted[i - 1] + 1);
					rendered.push(
						contiguous
							? `${docTitle} §${sorted[0]}–${sorted[sorted.length - 1]}`
							: `${docTitle} §${sorted.join(", §")}`,
					);
				}
			}
			return `*(${rendered.join("; ")})*`;
		},
	);

	return text;
}

const MARKDOWN_COMPONENTS: Components = {
	h1: ({ children }) => (
		<h1 className="text-[15px] font-bold text-slate-900 dark:text-white mt-3 mb-1.5 first:mt-0 border-b border-slate-200/70 dark:border-slate-800 pb-1">
			{children}
		</h1>
	),
	h2: ({ children }) => (
		<h2 className="text-[14px] font-bold text-slate-900 dark:text-white mt-3 mb-1.5 first:mt-0">
			{children}
		</h2>
	),
	h3: ({ children }) => (
		<h3 className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 mt-2.5 mb-1 first:mt-0">
			{children}
		</h3>
	),
	h4: ({ children }) => (
		<h4 className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-200 mt-2 mb-1 first:mt-0">
			{children}
		</h4>
	),
	p: ({ children }) => (
		<p className="text-[13px] leading-relaxed my-1.5 first:mt-0 last:mb-0">{children}</p>
	),
	ul: ({ children }) => (
		<ul className="list-disc pl-5 my-1.5 space-y-1 text-[13px] leading-relaxed">{children}</ul>
	),
	ol: ({ children }) => (
		<ol className="list-decimal pl-5 my-1.5 space-y-1 text-[13px] leading-relaxed">{children}</ol>
	),
	li: ({ children }) => <li className="leading-relaxed">{children}</li>,
	strong: ({ children }) => (
		<strong className="font-semibold text-slate-950 dark:text-white">{children}</strong>
	),
	em: ({ children }) => <em className="italic opacity-90">{children}</em>,
	blockquote: ({ children }) => (
		<blockquote className="my-2 border-l-3 border-primary/50 bg-slate-50/90 dark:bg-slate-800/60 px-3 py-1.5 rounded-r-lg text-[12.5px] text-slate-700 dark:text-slate-200">
			{children}
		</blockquote>
	),
	hr: () => <hr className="my-2.5 border-slate-200 dark:border-slate-800" />,
	a: ({ href, children }) => (
		<a
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			className="text-primary underline underline-offset-2 hover:opacity-80"
		>
			{children}
		</a>
	),
	table: ({ children }) => (
		<div className="my-2.5 w-full overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
			<table className="w-full border-collapse text-left text-[12px]">{children}</table>
		</div>
	),
	thead: ({ children }) => (
		<thead className="bg-slate-100/90 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
			{children}
		</thead>
	),
	th: ({ children }) => (
		<th className="px-2.5 py-1.5 font-semibold border-b border-slate-200 dark:border-slate-700 whitespace-nowrap">
			{children}
		</th>
	),
	td: ({ children }) => (
		<td className="px-2.5 py-1.5 border-b border-slate-100 dark:border-slate-800 align-top">
			{children}
		</td>
	),
	pre: ({ children }) => (
		<pre className="my-2 overflow-x-auto rounded-lg bg-slate-900 text-slate-100 p-2.5 text-[12px] font-mono leading-relaxed">
			{children}
		</pre>
	),
	code: ({ className, children }) => {
		const isBlock = Boolean(className && className.includes("language-"));
		if (isBlock) {
			return <code className={cn("font-mono text-[12px]", className)}>{children}</code>;
		}
		return (
			<code className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[12px] text-slate-900 dark:text-slate-100">
				{children}
			</code>
		);
	},
};

interface AiMessageContentProps {
	content: string;
	citations?: RagCitation[];
	className?: string;
}

export function AiMessageContent({ content, citations, className }: AiMessageContentProps) {
	const normalized = React.useMemo(
		() => normalizeAgentContent(content, citations),
		[content, citations],
	);

	return (
		<div className={cn("min-w-0 break-words", className)}>
			<ReactMarkdown
				remarkPlugins={[remarkGfm]}
				rehypePlugins={[rehypeRaw, [rehypeSanitize, SANITIZE_SCHEMA]]}
				components={MARKDOWN_COMPONENTS}
			>
				{normalized}
			</ReactMarkdown>
		</div>
	);
}
