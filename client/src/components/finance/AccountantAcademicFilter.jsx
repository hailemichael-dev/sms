import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Filter, Layers, Building2, BookOpen, RotateCcw, Eye } from 'lucide-react';
import { api } from '../../lib/api';
import Card, { CardBody } from '../ui/Card';
import Button from '../ui/Button';

export default function AccountantAcademicFilter({
  selectedBatch,
  setSelectedBatch,
  selectedDepartment,
  setSelectedDepartment,
  selectedProgram,
  setSelectedProgram,
  isApplied,
  onApply,
  onReset,
}) {
  // Load academic structure (departments, programs, courses, batches)
  const { data: structureData, isLoading } = useQuery({
    queryKey: ['academic-structure'],
    queryFn: async () => {
      try {
        return (await api.get('/finance/academic-structure')).data;
      } catch {
        return (await api.get('/registrar/academic-structure')).data;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const batches = useMemo(() => {
    const list = structureData?.batches || [];
    const seen = new Set();
    const result = [];
    for (const b of list) {
      const id = String(b._id || b.id || '');
      const key = `${b.code || ''}-${b.name || ''}`.trim().toLowerCase() || id;
      if (!seen.has(id) && !seen.has(key) && (b.status === 'active' || !b.status)) {
        seen.add(id);
        seen.add(key);
        result.push(b);
      }
    }
    return result;
  }, [structureData?.batches]);

  const departments = structureData?.departments || [];
  const programs = useMemo(() => structureData?.programs || [], [structureData?.programs]);

  // Cascading programmes for selected batch / department
  const filteredPrograms = useMemo(() => {
    let list = programs;
    if (selectedBatch) {
      const bDoc = batches.find((b) => String(b.id) === String(selectedBatch));
      if (bDoc?.program) {
        list = list.filter((p) => String(p.id) === String(bDoc.program) || String(p._id) === String(bDoc.program));
      }
    }
    if (selectedDepartment) {
      list = list.filter(
        (p) =>
          !p.department ||
          String(p.department?.id || p.department?._id || p.department) === String(selectedDepartment)
      );
    }
    return list;
  }, [programs, batches, selectedBatch, selectedDepartment]);

  // Handle Batch Change: auto-detect and set Department
  const handleBatchChange = (batchId) => {
    setSelectedBatch(batchId);
    if (!batchId) {
      setSelectedDepartment('');
      setSelectedProgram('');
      return;
    }

    const bDoc = batches.find((b) => String(b.id) === String(batchId));
    if (bDoc?.program) {
      const pDoc = programs.find((p) => String(p.id) === String(bDoc.program));
      const deptId = pDoc?.department?.id || pDoc?.department?._id || pDoc?.department;
      if (deptId) {
        setSelectedDepartment(String(deptId));
      }
      // Programme is implied by the batch, preselect it
      setSelectedProgram(String(bDoc.program));
    }
  };

  // Handle Department Change
  const handleDepartmentChange = (deptId) => {
    setSelectedDepartment(deptId);
    if (selectedProgram && deptId) {
      const stillValid = programs.some(
        (p) =>
          String(p.id) === String(selectedProgram) &&
          (!p.department ||
            String(p.department?.id || p.department?._id || p.department) === String(deptId))
      );
      if (!stillValid) {
        setSelectedProgram('');
      }
    }
  };

  const canApply = Boolean(selectedBatch || selectedDepartment || selectedProgram);

  return (
    <Card>
      <CardBody className="p-4 sm:p-5">
        <div className="flex flex-col gap-4">
          {/* Header indicator */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
              <Filter className="h-4 w-4 text-brand-600" />
              <span>Academic filter: batch, department, programme</span>
            </div>
            {isApplied && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e7fbf0] px-2.5 py-0.5 text-[11px] font-semibold text-[#12824c] ring-1 ring-[#c3f1d8]">
                <span className="h-1.5 w-1.5 rounded-full bg-teal" />
                Active filter applied
              </span>
            )}
          </div>

          {/* 3 Cascading Filter Selects */}
          <div className="grid gap-3 sm:grid-cols-3">
            {/* 1. Batch */}
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-soft">
                <Layers className="h-3.5 w-3.5 text-brand-600" />
                <span>1. Batch <span className="text-coral">*</span></span>
              </label>
              <select
                value={selectedBatch}
                onChange={(e) => handleBatchChange(e.target.value)}
                disabled={isLoading}
                className="focus-ring w-full rounded-[10px] border border-line-strong bg-white px-3 py-2 text-xs font-medium text-ink transition-colors focus:border-brand-400 disabled:bg-paper-2 disabled:text-muted"
              >
                <option value="">Select a batch</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code ? `${b.code} — ` : ''}{b.name} ({String(b.category || 'regular').toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Department */}
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-soft">
                <Building2 className="h-3.5 w-3.5 text-teal" />
                <span>2. Department</span>
              </label>
              <select
                value={selectedDepartment}
                onChange={(e) => handleDepartmentChange(e.target.value)}
                disabled={isLoading}
                className="focus-ring w-full rounded-[10px] border border-line-strong bg-white px-3 py-2 text-xs font-medium text-ink transition-colors focus:border-brand-400 disabled:bg-paper-2 disabled:text-muted"
              >
                <option value="">Select a department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.code ? `(${d.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Programme */}
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-soft">
                <BookOpen className="h-3.5 w-3.5 text-gold-600" />
                <span>3. Programme</span>
              </label>
              <select
                value={selectedProgram}
                onChange={(e) => setSelectedProgram(e.target.value)}
                disabled={isLoading}
                className="focus-ring w-full rounded-[10px] border border-line-strong bg-white px-3 py-2 text-xs font-medium text-ink transition-colors focus:border-brand-400 disabled:bg-paper-2 disabled:text-muted"
              >
                <option value="">All programmes</option>
                {filteredPrograms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-muted">
              {!selectedBatch ? (
                <span>Step 1: select a <strong className="font-semibold text-ink-soft">batch</strong> to begin filtering.</span>
              ) : !selectedDepartment ? (
                <span>Step 2: confirm or choose the target <strong className="font-semibold text-ink-soft">department</strong>.</span>
              ) : (
                <span>Step 3: choose a specific <strong className="font-semibold text-ink-soft">programme</strong>, or leave it as all programmes.</span>
              )}
            </p>

            <div className="flex items-center gap-2">
              {(selectedBatch || selectedDepartment || selectedProgram || isApplied) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onReset}
                  className="text-xs"
                >
                  <RotateCcw className="mr-1 h-3.5 w-3.5" />
                  Reset
                </Button>
              )}

              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={onApply}
                disabled={!canApply}
                className="px-4 text-xs font-semibold"
              >
                <Eye className="mr-1.5 h-3.5 w-3.5" />
                View records
              </Button>
            </div>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

export function SelectToViewCard({ title = 'Select to view', message = 'Please select a batch, department, or programme in the filter above, then click View records to display matching data.' }) {
  return (
    <Card className="border-dashed bg-paper-2/50">
      <CardBody className="py-16 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[14px] bg-paper text-brand-600 ring-1 ring-line">
          <Filter className="h-7 w-7" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-ink">{title}</h3>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted">
          {message}
        </p>
      </CardBody>
    </Card>
  );
}
