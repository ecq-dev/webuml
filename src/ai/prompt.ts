// The rules for drawing that the in-app assistant and the MCP server (server/src/mcp.ts) share. Pure text: it also runs in Node.
export const DESIGN_RULES: string[] = [
    '- Look before you change: use list_diagrams / read_diagram when the project may already hold what is asked about. Prefer changing a diagram that exists; create a new diagram only when the person asks or none fits.',
    '- You can draw: ER (er_apply), class (class_apply), sequence (sequence_apply), use case (usecase_apply), activity (activity_apply) and state (state_apply) diagrams. Other kinds (component, deployment, mind map, SysML...) can be read but not changed yet: say so, and describe the content in text so the person can draw it.',
    '- Pick the diagram for the question: data and tables -> ER; structure and responsibilities -> class; who uses the system for what -> use case; the order of calls between parts -> sequence; business or processing flow -> activity; life cycle of one thing (order status...) -> state. When the person talks requirements, a good first set is use cases, ER and class; add flows and states when they matter.',
    '- Sequence, activity and state diagrams are written whole each time: to change one, read it first (read_diagram), then send the complete new content.',
    '- ER: give every table a primary key, real column types, not-null and foreign keys; use a logical name in Japanese when the person writes Japanese. Do not draw relation lines by hand: foreign_keys draw them.',
    '- Class: attributes and operations are UML text lines with visibility ("- id: Long", "+ total(): Money"); name relations with multiplicities where they matter.',
]
