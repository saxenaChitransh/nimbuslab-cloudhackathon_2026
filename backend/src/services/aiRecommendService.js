const { OS_IMAGES, VM_LIMITS, BILLING_RATES } = require('../config/systemConfig');

/**
 * Deterministic natural-language parser used as fallback (and zero-key mode)
 * for requests like: "a Linux machine for a Python lab of 40 students".
 */
function parsePromptDeterministically(prompt) {
  const text = (prompt || '').toLowerCase();

  // Extract student / user count if mentioned
  const studentMatch = text.match(/(\d+)\s*(student|user|developer|member|people|concurrent)/);
  const count = studentMatch ? parseInt(studentMatch[1], 10) : null;

  // Choose OS image
  let osImageId = 'ubuntu-24-04';
  if (/python|jupyter|ml|machine learning|data science|ai|pandas|numpy/.test(text)) {
    osImageId = 'python-lab-ubuntu';
  } else if (/alpine|tiny|minimal|micro|lightweight|container/.test(text)) {
    osImageId = 'alpine-3-20';
  } else if (/debian|postgres|mysql|database|db|sql/.test(text)) {
    osImageId = 'debian-12';
  } else if (/rocky|rhel|redhat|centos|enterprise|security/.test(text)) {
    osImageId = 'rocky-9';
  }

  // Size heuristics
  let vcpu = 2;
  let ramGb = 4;
  let rationale = 'Balanced default sizing for a small classroom or project service.';

  if (/ml|machine learning|deep learning|training|gpu|heavy|simulation/.test(text)) {
    vcpu = 8;
    ramGb = 16;
    rationale = 'High CPU and RAM allocation for data processing, model training, or heavy lab workloads.';
  } else if (count && count >= 60) {
    vcpu = 12;
    ramGb = 20;
    rationale = `Sized for ~${count} concurrent users with generous headroom.`;
  } else if (count && count >= 30) {
    vcpu = 6;
    ramGb = 12;
    rationale = `Sized for a lab batch of ~${count} students running scripts/notebooks simultaneously.`;
  } else if (count && count >= 10) {
    vcpu = 4;
    ramGb = 8;
    rationale = `Sized for a group of ~${count} concurrent users.`;
  } else if (/database|postgres|mongodb|redis|analytics|compiler|build/.test(text)) {
    vcpu = 4;
    ramGb = 8;
    rationale = 'Extra memory buffer recommended for database caches and compilation workloads.';
  } else if (/tiny|micro|test|demo|static|ping|alpine|lightweight/.test(text)) {
    vcpu = 1;
    ramGb = 2;
    rationale = 'Minimal footprint suited for lightweight testing, bots, or static services.';
  }

  // Clamp strictly to config limits
  vcpu = Math.max(VM_LIMITS.minVcpu, Math.min(VM_LIMITS.maxVcpu, vcpu));
  ramGb = Math.max(VM_LIMITS.minRamGb, Math.min(VM_LIMITS.maxRamGb, ramGb));

  const img = OS_IMAGES.find((i) => i.id === osImageId) || OS_IMAGES[0];
  vcpu = Math.max(vcpu, img.minVcpu);
  ramGb = Math.max(ramGb, img.minRamGb);

  const nameSlug = osImageId.split('-').slice(0, 2).join('-');
  const suggestedName = count ? `${nameSlug}-${count}u` : `${nameSlug}-vm`;
  const hourlyCost = Number(
    (vcpu * BILLING_RATES.perVcpuHour + ramGb * BILLING_RATES.perRamGbHour).toFixed(2)
  );

  return {
    provider: 'NimbusLab Smart Sizing Engine (Local Rule-Based)',
    suggestedName,
    vcpu,
    ramGb,
    osImageId: img.id,
    osImageName: img.name,
    estimatedHourlyCostInr: hourlyCost,
    rationale,
  };
}

/**
 * Optional AI Bonus: Uses free Hugging Face Inference API if HF_API_TOKEN is configured,
 * otherwise cleanly falls back to deterministic rule-based sizing.
 */
async function recommendVmSpec(prompt) {
  const token = process.env.HF_API_TOKEN;
  const model = process.env.HF_MODEL || 'mistralai/Mistral-7B-Instruct-v0.3';

  if (!token) {
    return parsePromptDeterministically(prompt);
  }

  try {
    const allowedIds = OS_IMAGES.map((i) => i.id).join(', ');
    const response = await fetch(`https://api-inference.huggingface.co/models/${model}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: `You are a cloud sizing assistant. Given the request: "${prompt}", respond ONLY with valid JSON: {"suggestedName":"short-kebab-name","vcpu":<int 1-${VM_LIMITS.maxVcpu}>,"ramGb":<int 1-${VM_LIMITS.maxRamGb}>,"osImageId":"one of [${allowedIds}]","rationale":"one short sentence"}`,
        parameters: { max_new_tokens: 160, temperature: 0.2, return_full_text: false },
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      throw new Error(`HF API returned ${response.status}`);
    }

    const data = await response.json();
    const rawText = Array.isArray(data) ? data[0]?.generated_text : data?.generated_text;
    const jsonMatch = rawText && rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON block in model output');

    const parsed = JSON.parse(jsonMatch[0]);
    const img = OS_IMAGES.find((i) => i.id === parsed.osImageId) || OS_IMAGES[0];
    const vcpu = Math.max(img.minVcpu, Math.min(VM_LIMITS.maxVcpu, Math.round(Number(parsed.vcpu) || 2)));
    const ramGb = Math.max(img.minRamGb, Math.min(VM_LIMITS.maxRamGb, Math.round(Number(parsed.ramGb) || 4)));

    return {
      provider: `Hugging Face Inference (${model})`,
      suggestedName: String(parsed.suggestedName || 'nimbus-vm')
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .slice(0, 32),
      vcpu,
      ramGb,
      osImageId: img.id,
      osImageName: img.name,
      estimatedHourlyCostInr: Number(
        (vcpu * BILLING_RATES.perVcpuHour + ramGb * BILLING_RATES.perRamGbHour).toFixed(2)
      ),
      rationale: String(parsed.rationale || 'Sized by AI assistant.'),
    };
  } catch (err) {
    console.warn(`AI recommendation fallback triggered: ${err.message}`);
    const fallback = parsePromptDeterministically(prompt);
    return {
      ...fallback,
      provider: 'NimbusLab Smart Sizing Engine (Fallback)',
    };
  }
}

module.exports = {
  parsePromptDeterministically,
  recommendVmSpec,
};
