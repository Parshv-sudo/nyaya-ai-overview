import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { InviteMemberModal } from './InviteMemberModal';
import type { Matter } from '../types';

const sampleMatter: Matter = {
  id: '10',
  code: 'NY-10',
  title: 'Test Arbitration',
  client: 'Acme Ltd',
  caseDescription: '',
  jurisdiction: 'Delhi High Court',
  nextHearing: 'TBD',
  status: 'Active',
  keyIssues: [],
  missingInfoNote: '',
  summaryText: [],
  timeline: [],
  documentsCount: 1,
  indexedCount: 1,
  documents: [{ id: 42, file_name: 'petition.pdf' }],
  opposingCounsels: [],
  internalNotes: '',
  members: [],
};

describe('InviteMemberModal', () => {
  it('renders an accessible dialog and closes on Escape', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <InviteMemberModal isOpen onClose={onClose} matter={sampleMatter} onInvite={vi.fn()} />
    );

    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid email and requires document selection for single-document guest scope', async () => {
    const user = userEvent.setup();
    const onInvite = vi.fn();

    render(
      <InviteMemberModal isOpen onClose={vi.fn()} matter={sampleMatter} onInvite={onInvite} />
    );

    await user.type(screen.getByLabelText(/email address/i), 'not-an-email');
    await user.click(screen.getByRole('radio', { name: /single document only/i }));
    await user.click(screen.getByRole('button', { name: /send invite/i }));

    expect(await screen.findByText(/valid email address/i)).toBeInTheDocument();
    expect(await screen.findByText(/please select a document for single-document guest access/i)).toBeInTheDocument();
    expect(onInvite).not.toHaveBeenCalled();
  });

  it('calls onInvite with scoped document id on valid submission', async () => {
    const user = userEvent.setup();
    const onInvite = vi.fn();
    const onClose = vi.fn();

    render(
      <InviteMemberModal isOpen onClose={onClose} matter={sampleMatter} onInvite={onInvite} />
    );

    await user.type(screen.getByLabelText(/email address/i), 'reviewer@chambers.in');
    await user.click(screen.getByRole('radio', { name: /single document only/i }));
    await user.selectOptions(screen.getByRole('combobox', { name: '' }), '42');
    await user.click(screen.getByRole('button', { name: /send invite/i }));

    expect(onInvite).toHaveBeenCalledWith('reviewer@chambers.in', 'GUEST', 'document:42');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
