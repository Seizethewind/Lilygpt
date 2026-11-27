import { FunctionDeclaration, Type } from '@google/genai';

export function declareAgentTools(): FunctionDeclaration[] {
  return [
    {
      name: 'evaluateMath',
      description:
        'Safely evaluates an arithmetic or numeric expression (+, -, *, /, %, ^, parentheses) and returns the exact result.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          expression: {
            type: Type.STRING,
            description: 'The mathematical expression to evaluate, e.g. "(142.5 * 1.08) / 3".',
          },
        },
        required: ['expression'],
      },
    },
    {
      name: 'searchSessionDocuments',
      description:
        'Searches the text of documents currently attached to the user session and returns matching excerpts with line numbers.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description: 'Keyword or short phrase to search inside attached documents.',
          },
        },
        required: ['query'],
      },
    },
    {
      name: 'structureChecklist',
      description:
        'Formats a list of action items with priority labels into a clean structured summary for verification.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Short title for the checklist.',
          },
          items: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Ordered action items to normalize.',
          },
        },
        required: ['title', 'items'],
      },
    },
  ];
}
