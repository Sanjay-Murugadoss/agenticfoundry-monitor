import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Copy, Play, Upload, Zap } from 'lucide-react';
import { api, API_BASE_URL, formatApiError } from '../lib/api';
import { isImageFile, MAX_PART_BYTES, runBrowserOcr, splitFileInto50MbParts } from '../lib/browserOcr';

const CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB chunks (fast & safe under Cloudflare/Render limits)

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

export function RunWorkflowPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'upload' | 'presets' | 'scheduler'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [vesselName, setVesselName] = useState('MV Pacific Horizon');
  const [sourceConnector, setSourceConnector] = useState('Manual Upload');
  const [ticketingTarget, setTicketingTarget] = useState('Built-in Marine Desk');
  const [browserOcrEnabled, setBrowserOcrEnabled] = useState(true);
  const [running, setRunning] = useState(false);
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [statusLabel, setStatusLabel] = useState('');
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [snippetLang, setSnippetLang] = useState<'curl' | 'python' | 'js'>('curl');

  const { data: scheduler } = useQuery({
    queryKey: ['scheduler'],
    queryFn: async () => (await api.get('/scheduler')).data,
  });

  const invalidateAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['metrics'] }),
      qc.invalidateQueries({ queryKey: ['metrics-badge'] }),
      qc.invalidateQueries({ queryKey: ['executions'] }),
      qc.invalidateQueries({ queryKey: ['parts'] }),
      qc.invalidateQueries({ queryKey: ['maintenance'] }),
      qc.invalidateQueries({ queryKey: ['scheduler'] }),
    ]);
  };

  const pollExecutionUntilDone = async (executionId: string) => {
    setStatusLabel('Running 6-Agent PP-OCR Pipeline in background…');
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const detail = (await api.get(`/executions/${executionId}`)).data;
        if (detail.status !== 'running') {
          if (detail.status === 'error') {
            throw new Error(detail.error_message || 'Background pipeline failed.');
          }
          setResult({
            ok: true,
            executionId: detail.id,
            durationMs: detail.duration_ms,
            partsCount: detail.output?.partsExtracted?.length || 0,
            jobsCount: detail.output?.maintenanceJobs?.length || 0,
            avgConfidence: detail.output?.avgConfidence || 0.9,
            output: detail.output,
          });
          return;
        }
      } catch (pollErr: any) {
        if (pollErr?.response?.status && pollErr.response.status < 500) {
          throw pollErr;
        }
      }
    }
    throw new Error('Processing is still running in background. Check Executions page shortly.');
  };

  const handleUploadRun = async () => {
    if (!file) {
      setError('Select a .pdf, .png, .jpg, .txt, or .csv ship manual file first.');
      return;
    }
    setError('');
    setResult(null);
    setRunning(true);
    setProgressPct(0);
    setStatusLabel('Preparing upload…');

    try {
      let res: any;
      if (browserOcrEnabled && isImageFile(file)) {
        const parts50 = splitFileInto50MbParts(file);
        const combinedTexts: string[] = [];
        for (const part of parts50) {
          setStatusLabel(
            parts50.length > 1
              ? `Browser OCR Part ${part.partIndex}/${part.totalParts} (${formatBytes(part.size)}) — 0 MB server RAM…`
              : `Running OCR in browser for ${file.name} (0 MB server RAM)…`
          );
          const ocr = await runBrowserOcr(part.blob, part.filename, (pct, st) => {
            const overall = Math.round(((part.partIndex - 1 + pct / 100) / part.totalParts) * 100);
            setProgressPct(overall);
            setStatusLabel(`Browser OCR (${overall}%): ${st}`);
          });
          combinedTexts.push(ocr.text);
        }
        setStatusLabel('Sending extracted text to 6-Agent Marine Pipeline…');
        res = (
          await api.post('/pipeline/call', {
            text: combinedTexts.join('\n\n'),
            vesselName,
            manualName: file.name,
            ticketingTarget,
          })
        ).data;
        setProgressPct(100);
      } else if (file.size > 2 * 1024 * 1024) {
        // Split files > 50 MB into 50 MB RAM-safe parts, each uploaded in 2 MB chunks
        const parts50 = splitFileInto50MbParts(file);
        let lastPartRes: any = null;
        let totalPartsExtracted = 0;
        let totalJobsExtracted = 0;

        for (const part of parts50) {
          const partPrefix = parts50.length > 1 ? `[Part ${part.partIndex}/${part.totalParts}] ` : '';
          const initRes = (
            await api.post('/pipeline/upload/init', {
              filename: part.filename,
              vessel_name: vesselName,
              ticketing_target: ticketingTarget,
            })
          ).data;
          const uploadId = initRes.uploadId;
          const totalChunks = Math.ceil(part.size / CHUNK_SIZE);

          for (let idx = 0; idx < totalChunks; idx++) {
            const start = idx * CHUNK_SIZE;
            const end = Math.min(part.size, start + CHUNK_SIZE);
            const chunkBlob = part.blob.slice(start, end);
            const fd = new FormData();
            fd.append('upload_id', uploadId);
            fd.append('chunk', chunkBlob, part.filename);
            setStatusLabel(
              `${partPrefix}Uploading chunk ${idx + 1} of ${totalChunks} (${formatBytes(end)} / ${formatBytes(part.size)})…`
            );
            await api.post('/pipeline/upload/chunk', fd, { timeout: 120000 });
            const partPct = (idx + 1) / totalChunks;
            setProgressPct(Math.round(((part.partIndex - 1 + partPct) / part.totalParts) * 100));
          }

          setStatusLabel(`${partPrefix}Assembling & running 6-Agent PP-OCR Pipeline…`);
          const completeRes = (
            await api.post('/pipeline/upload/complete', {
              upload_id: uploadId,
              filename: part.filename,
              vessel_name: vesselName,
              ticketing_target: ticketingTarget,
            })
          ).data;

          if (completeRes.status === 'running' && completeRes.executionId) {
            await pollExecutionUntilDone(completeRes.executionId);
          } else {
            lastPartRes = completeRes;
            totalPartsExtracted += completeRes.partsCount || 0;
            totalJobsExtracted += completeRes.jobsCount || 0;
          }
        }

        if (lastPartRes) {
          res = {
            ...lastPartRes,
            partsCount: totalPartsExtracted || lastPartRes.partsCount,
            jobsCount: totalJobsExtracted || lastPartRes.jobsCount,
            splitParts: parts50.length,
          };
        }
      } else {
        setStatusLabel(`Uploading ${file.name} (${formatBytes(file.size)})…`);
        const fd = new FormData();
        fd.append('file', file);
        fd.append('vessel_name', vesselName);
        fd.append('ticketing_target', ticketingTarget);
        res = (await api.post('/pipeline/upload', fd, { timeout: 120000 })).data;
        setProgressPct(100);
      }

      if (res.status === 'running' && res.executionId) {
        await pollExecutionUntilDone(res.executionId);
      } else {
        setResult(res);
      }
      await invalidateAll();
    } catch (err: any) {
      setError(formatApiError(err, 'Upload extraction failed.'));
    } finally {
      setRunning(false);
      setProgressPct(null);
      setStatusLabel('');
    }
  };

  const handlePresetRun = async (preset: string) => {
    setError('');
    setResult(null);
    setRunning(true);
    try {
      const res = (await api.post('/pipeline/run', { preset, ticketing_target: ticketingTarget })).data;
      setResult(res);
      await invalidateAll();
    } catch (err: any) {
      setError(formatApiError(err, 'Preset extraction failed.'));
    } finally {
      setRunning(false);
    }
  };

  const toggleScheduler = async () => {
    await api.post('/scheduler', { enabled: !scheduler?.enabled });
    await qc.invalidateQueries({ queryKey: ['scheduler'] });
  };

  const setSchedulerInterval = async (interval_min: number) => {
    await api.post('/scheduler', { interval_min });
    await qc.invalidateQueries({ queryKey: ['scheduler'] });
  };

  const triggerCycleNow = async () => {
    setRunning(true);
    try {
      const res = (await api.post('/scheduler/trigger-now')).data;
      setResult(res);
      await invalidateAll();
    } finally {
      setRunning(false);
    }
  };

  const runDemoOcr = async () => {
    setError('');
    setResult(null);
    setRunning(true);
    try {
      const res = (await api.post('/pipeline/demo-ocr', { vessel_name: vesselName, ticketing_target: ticketingTarget })).data;
      setResult(res);
      await invalidateAll();
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || 'Demo OCR failed.');
    } finally {
      setRunning(false);
    }
  };

  const testApiCallNow = async () => {
    setError('');
    setResult(null);
    setRunning(true);
    try {
      const res = (
        await api.post('/pipeline/call', {
          vesselName,
          text: 'Replace Seal Kit P/N CP-4481-A (Qty 2, CRITICAL) every 4000 Hrs.',
        })
      ).data;
      setResult(res);
      await invalidateAll();
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || 'API call failed.');
    } finally {
      setRunning(false);
    }
  };

  const snippets = {
    curl: `curl -X POST "${API_BASE_URL}/pipeline/call" \\\n  -H "Content-Type: application/json" \\\n  -d '{"vesselName":"MV Pacific Horizon","text":"Replace Seal Kit P/N CP-4481-A (Qty 2, CRITICAL) every 4000 Hrs."}'`,
    python: `import httpx\nhttpx.post("${API_BASE_URL}/pipeline/call", json={"vesselName": "MV Pacific Horizon", "text": "Replace Seal Kit P/N CP-4481-A (Qty 2, CRITICAL)"})`,
    js: `fetch("${API_BASE_URL}/pipeline/call", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({ vesselName: "MV Pacific Horizon", text: "Replace Seal Kit P/N CP-4481-A (Qty 2, CRITICAL)" })\n});`,
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="af-card p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setTab('upload')}
            className={`cosmos-input text-xs font-semibold cursor-pointer ${
              tab === 'upload' ? 'border-[var(--brand)] text-[var(--brand)]' : ''
            }`}
          >
            Upload Ship Manual (PP-OCR)
          </button>
          <button
            onClick={() => setTab('presets')}
            className={`cosmos-input text-xs font-semibold cursor-pointer ${
              tab === 'presets' ? 'border-[var(--brand)] text-[var(--brand)]' : ''
            }`}
          >
            Marine Presets
          </button>
          <button
            onClick={() => setTab('scheduler')}
            className={`cosmos-input text-xs font-semibold cursor-pointer ${
              tab === 'scheduler' ? 'border-[var(--brand)] text-[var(--brand)]' : ''
            }`}
          >
            Scheduler & REST API
          </button>
        </div>

        {tab === 'upload' && (
          <div className="space-y-3">
            <label className="block border-2 border-dashed border-[var(--bd)] hover:border-[var(--brand)] rounded-xl p-6 text-center cursor-pointer bg-[var(--bg)]">
              <Upload className="w-6 h-6 mx-auto mb-2 text-[var(--brand)]" />
              <div className="text-xs font-semibold">
                {file ? `${file.name} (${formatBytes(file.size)})` : 'Click to upload .pdf, .png, .jpg, .txt, or .csv (supports up to 400 MB)'}
              </div>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setError('');
                }}
                className="hidden"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="text-[11px] text-[var(--mut)]">Vessel Name</label>
                <input value={vesselName} onChange={(e) => setVesselName(e.target.value)} className="cosmos-input w-full text-xs mt-1" />
              </div>
              <div>
                <label className="text-[11px] text-[var(--mut)]">Source Connector</label>
                <select value={sourceConnector} onChange={(e) => setSourceConnector(e.target.value)} className="cosmos-input w-full text-xs mt-1">
                  <option value="Manual Upload">Manual Upload</option>
                  <option value="Google Drive">Google Drive</option>
                  <option value="SharePoint">SharePoint</option>
                  <option value="Box">Box</option>
                  <option value="S3 / Azure / GCS">S3 / Azure / GCS</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-[var(--mut)]">Ticketing Target</label>
                <select value={ticketingTarget} onChange={(e) => setTicketingTarget(e.target.value)} className="cosmos-input w-full text-xs mt-1">
                  <option value="Built-in Marine Desk">Built-in Marine Desk</option>
                  <option value="ServiceNow">ServiceNow</option>
                  <option value="Jira SM">Jira SM</option>
                  <option value="Freshdesk">Freshdesk</option>
                  <option value="Zoho">Zoho</option>
                </select>
              </div>
            </div>

            {running && (
              <div className="p-3.5 rounded-xl bg-[var(--card2)] border border-[var(--bd)] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--brand)]">{statusLabel || 'Processing…'}</span>
                  {progressPct !== null && <span className="font-mono">{progressPct}%</span>}
                </div>
                {progressPct !== null && (
                  <div className="w-full h-2 rounded-full bg-[var(--bd)] overflow-hidden">
                    <div className="h-full bg-[var(--teal)] transition-all" style={{ width: `${progressPct}%` }} />
                  </div>
                )}
                <div className="flex items-center justify-between text-[11px] font-mono text-[var(--mut)] pt-1">
                  <span className="text-[var(--ok)]">Ingesting</span>
                  <span>→</span>
                  <span className="text-[var(--brand)]">Running PP-OCRv4</span>
                  <span>→</span>
                  <span>Extracting Parts</span>
                  <span>→</span>
                  <span>Complete</span>
                </div>
              </div>
            )}

            {error && (
              <div className="text-xs text-[var(--bad)] bg-[var(--bad)]/10 border border-[var(--bad)]/30 rounded-lg p-3">
                {error}
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-[var(--mut)] cursor-pointer">
              <input
                type="checkbox"
                checked={browserOcrEnabled}
                onChange={(e) => setBrowserOcrEnabled(e.target.checked)}
              />
              <span>Run image OCR in browser (Tesseract.js — 0 MB server RAM)</span>
            </label>

            {file && file.size > MAX_PART_BYTES && (
              <div className="text-[11px] font-semibold text-[var(--brand)] bg-[var(--brand)]/10 border border-[var(--brand)]/30 rounded-lg px-3 py-2">
                Large file ({formatBytes(file.size)}) — automatically split into{' '}
                {Math.ceil(file.size / MAX_PART_BYTES)} × 50 MB RAM-safe parts.
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <button onClick={handleUploadRun} disabled={running} className="af-btn-pri flex-1 py-2.5 text-xs flex items-center justify-center gap-2">
                <Play className="w-3.5 h-3.5" />
                {running ? '⏳ Processing…' : '▶ Run PP-OCR Extraction'}
              </button>
              <button
                type="button"
                onClick={runDemoOcr}
                disabled={running}
                className="cosmos-input py-2.5 px-3 text-xs font-semibold text-[var(--teal)] border-[var(--teal)]/50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" /> 1-Click Live Scanned Image OCR Test
              </button>
            </div>
          </div>
        )}

        {tab === 'presets' && (
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--mut)]">1-Click Marine Manual Presets</div>
            <button disabled={running} onClick={() => handlePresetRun('cargo-pump')} className="cosmos-input w-full text-left text-xs font-semibold hover:border-[var(--brand)] cursor-pointer">
              ▶ MV Pacific Horizon — Cargo Pumping & Ballast Manual
            </button>
            <button disabled={running} onClick={() => handlePresetRun('main-engine')} className="cosmos-input w-full text-left text-xs font-semibold hover:border-[var(--brand)] cursor-pointer">
              ▶ MT Ocean Vanguard — Main Engine & Aux Boiler Manual
            </button>
            <button disabled={running} onClick={() => handlePresetRun('inert-gas')} className="cosmos-input w-full text-left text-xs font-semibold hover:border-[var(--brand)] cursor-pointer">
              ▶ MV Coral Star — Inert Gas & Deck Machinery Manual
            </button>
          </div>
        )}

        {tab === 'scheduler' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[var(--card2)] border border-[var(--bd)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--brand)]" /> Automated Scheduler
                </span>
                <button onClick={toggleScheduler} className="cosmos-input text-[11px] font-semibold cursor-pointer">
                  {scheduler?.enabled ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={scheduler?.interval_min || 15}
                  onChange={(e) => setSchedulerInterval(Number(e.target.value))}
                  className="cosmos-input text-xs"
                >
                  <option value={5}>Every 5m</option>
                  <option value={15}>Every 15m</option>
                  <option value={30}>Every 30m</option>
                  <option value={60}>Every 60m</option>
                </select>
                <button disabled={running} onClick={triggerCycleNow} className="af-btn-pri px-3 py-1.5 text-xs flex-1">
                  Trigger Cycle Now
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--mut)]">External REST Call API</span>
                <div className="flex gap-1">
                  {(['curl', 'python', 'js'] as const).map((l) => (
                    <button
                      key={l}
                      onClick={() => setSnippetLang(l)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono ${snippetLang === l ? 'bg-[var(--brand)]/20 text-[var(--brand)]' : 'text-[var(--mut)]'}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative">
                <pre className="font-mono text-[11px] bg-[var(--bg)] p-3 rounded-lg border border-[var(--bd)] overflow-x-auto">
                  {snippets[snippetLang]}
                </pre>
                <button
                  onClick={() => navigator.clipboard.writeText(snippets[snippetLang])}
                  className="absolute top-2 right-2 cosmos-input p-1 text-[10px]"
                  title="Copy snippet"
                >
                  <Copy className="w-3 h-3" />
                </button>
              </div>
              <button
                type="button"
                disabled={running}
                onClick={testApiCallNow}
                className="cosmos-input text-xs font-semibold w-full cursor-pointer hover:border-[var(--brand)]"
              >
                ▶ Test API Call Now
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="af-card p-5 space-y-3">
        <h3 className="text-xs font-semibold text-[var(--mut)]">Live 6-Agent Pipeline Output</h3>
        {!result ? (
          <div className="text-xs text-[var(--mut)] py-12 text-center">
            Upload a ship manual (up to 400 MB) or trigger a preset to inspect PP-OCR text, extracted spare parts, and maintenance jobs.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--ok)]">
                ✔ Done in {(result.durationMs / 1000).toFixed(2)}s · {result.partsCount} parts · {result.jobsCount} jobs · Conf {(result.avgConfidence * 100).toFixed(0)}%
              </div>
              <Link to={`/executions/${result.executionId}`} className="text-xs font-semibold text-[var(--brand)] no-underline">
                View execution detail ›
              </Link>
            </div>
            <pre className="font-mono text-xs bg-[var(--card2)] p-3 rounded-lg overflow-x-auto max-h-[420px]">
              {JSON.stringify(result.output, null, 2)}
            </pre>
          </>
        )}
      </div>
    </div>
  );
}
