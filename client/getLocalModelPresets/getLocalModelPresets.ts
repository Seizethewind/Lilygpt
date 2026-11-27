import type { LocalModelPreset } from '../agentTypes/agentTypes.ts';

export function getLocalModelPresets(): LocalModelPreset[] {
  return [
    {
      id: 'qwen3-0.6b',
      label: 'Qwen3-0.6B (Default)',
      hfRepoId: 'onnx-community/Qwen3-0.6B-ONNX',
      parameterLabel: '600M',
      webgpuDtype: 'q4f16',
      wasmDtype: 'q4',
      summary: 'Pre-trained Qwen3 with native thinking blocks and structured tool calling.',
    },
    {
      id: 'qwen2.5-0.5b',
      label: 'Qwen2.5-0.5B-Instruct',
      hfRepoId: 'onnx-community/Qwen2.5-0.5B-Instruct',
      parameterLabel: '500M',
      webgpuDtype: 'q4f16',
      wasmDtype: 'q4',
      summary: 'Compact Qwen2.5 instruction preset for JSON tool schemas.',
    },
    {
      id: 'smollm2-135m',
      label: 'SmolLM2-135M-Instruct',
      hfRepoId: 'onnx-community/SmolLM2-135M-Instruct-ONNX-MHA',
      parameterLabel: '135M',
      webgpuDtype: 'q4',
      wasmDtype: 'q4',
      summary: 'Ultra-lightweight 100M-class local preset for constrained devices.',
    },
  ];
}
