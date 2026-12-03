import { useAuthStore } from '../store/authStore';
import { ProfileCompletionModal } from './modals/ProfileCompletionModal';

const ProfileCompletionHost = () => {
  const requiresProfileCompletion = useAuthStore((state) => state.requiresProfileCompletion);
  const manualProfileCompletionOpen = useAuthStore((state) => state.manualProfileCompletionOpen);
  const closeProfileCompletion = useAuthStore((state) => state.closeProfileCompletion);
  const hasUser = useAuthStore((state) => !!state.user);

  if (!hasUser) return null;

  if (requiresProfileCompletion) return <ProfileCompletionModal gated />;

  if (manualProfileCompletionOpen) {
    return <ProfileCompletionModal onCompleted={closeProfileCompletion} />;
  }

  return null;
};

export default ProfileCompletionHost;
