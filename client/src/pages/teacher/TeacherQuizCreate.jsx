import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage } from '../../lib/api';
import TeacherPageHeader from '../../components/teacher/TeacherPageHeader';
import QuizBuilder from '../../components/teacher/QuizBuilder';
import Alert from '../../components/ui/Alert';
import { SkeletonRows } from '../../components/ui/Skeleton';

export default function TeacherQuizCreate() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');

  const optionsQuery = useQuery({
    queryKey: ['teacher', 'quiz-options'],
    queryFn: async () => (await api.get('/teacher/quizzes/options')).data,
  });

  const allocationQuery = useQuery({
    queryKey: ['teacher', 'quiz-allocation', selectedAssignmentId],
    queryFn: async () => (await api.get(`/teacher/quizzes/allocation/${selectedAssignmentId}`)).data,
    enabled: Boolean(selectedAssignmentId),
  });

  const createMutation = useMutation({
    mutationFn: async ({ assignmentId, payload }) =>
      (await api.post(`/teacher/courses/${assignmentId}/quizzes`, payload)).data,
    onSuccess: (data) => {
      toast.success('Quiz created as draft.');
      queryClient.invalidateQueries({ queryKey: ['teacher', 'quizzes'] });
      queryClient.invalidateQueries({ queryKey: ['teacher', 'quiz-options'] });
      navigate(`/teacher/quizzes/${data.quiz.id}`);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not create quiz.')),
  });

  const finalizeMutation = useMutation({
    mutationFn: async () =>
      (await api.post(`/teacher/courses/${selectedAssignmentId}/quizzes/finalize-allocation`)).data,
    onSuccess: () => {
      toast.success('Quiz allocation finalized for this course.');
      queryClient.invalidateQueries({ queryKey: ['teacher', 'quiz-allocation', selectedAssignmentId] });
      queryClient.invalidateQueries({ queryKey: ['teacher', 'quiz-options'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not finalize quiz allocation.')),
  });

  if (optionsQuery.isLoading) return <SkeletonRows rows={6} />;
  if (optionsQuery.isError) {
    return (
      <div className="space-y-6">
        <TeacherPageHeader backTo="/teacher/quizzes" eyebrow="Quizzes & Exams" title="Create Quiz" />
        <Alert tone="danger">{errorMessage(optionsQuery.error, 'Could not load course offerings.')}</Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <TeacherPageHeader
        backTo="/teacher/quizzes"
        eyebrow="Quizzes & Exams"
        title="Create Online Quiz"
        subtitle="Build questions, configure timing and security settings, and allocate marks against the course mark policy."
      />

      <QuizBuilder
        courses={optionsQuery.data?.courses || []}
        allocation={allocationQuery.data || null}
        onAssignmentChange={setSelectedAssignmentId}
        onSave={(payload, assignmentId) => createMutation.mutate({ assignmentId, payload })}
        saving={createMutation.isPending}
        saveLabel="Create Quiz (Draft)"
        onFinalizeAllocation={() => {
          if (window.confirm('Confirm that no further quiz marks will be allocated for this course?')) {
            finalizeMutation.mutate();
          }
        }}
        finalizing={finalizeMutation.isPending}
      />
    </div>
  );
}
