import type { ReactNode } from 'react';
import Modal from '../../../components/Modal';

type Mode = 'create' | 'edit' | 'remove-group' | 'review' | 'close' | 'archive' | 'unarchive' | 'delete';
const TEXT: Record<Mode, [string, string]> = {
  create: ['Create campaign', 'Set up a new performance review campaign.'],
  edit: ['Edit campaign', 'Update the campaign details and schedule.'],
  'remove-group': ['Remove campaign groups', 'Review the configuration affected by this change.'],
  review: ['Move to review', 'Review the latest operational completion before confirming.'],
  close: ['Close campaign', 'Review the latest operational completion before confirming.'],
  archive: ['Archive campaign', 'Confirm this campaign visibility change.'],
  unarchive: ['Unarchive campaign', 'Confirm this campaign visibility change.'],
  delete: ['Delete campaign', 'This action cannot be undone.'],
};

export default function CampaignModal({
  mode,
  onClose,
  children,
}: {
  mode: Mode;
  onClose: () => void;
  children: ReactNode;
}) {
  const [title, description] = TEXT[mode];
  return (
    <Modal
      id={`${mode}-campaign`}
      variant="campaign"
      title={title}
      description={description}
      closeLabel="Close dialog"
      onClose={onClose}
    >
      {children}
    </Modal>
  );
}
