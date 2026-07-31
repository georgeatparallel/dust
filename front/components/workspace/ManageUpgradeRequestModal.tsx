import type { MembershipUpgradeRequestType } from "@app/types/memberships";
import {
  Button,
  Check,
  Dialog,
  DialogContainer,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@dust-tt/sparkle";

interface ManageUpgradeRequestModalProps {
  request: MembershipUpgradeRequestType | null;
  onClose: () => void;
  canUpgradePlan: boolean;
  onUpgradePlan: (request: MembershipUpgradeRequestType) => void;
  onAllowUnlimitedSpend: (request: MembershipUpgradeRequestType) => void;
  onSetCreditAmount: (request: MembershipUpgradeRequestType) => void;
}

export function ManageUpgradeRequestModal({
  request,
  onClose,
  canUpgradePlan,
  onUpgradePlan,
  onAllowUnlimitedSpend,
  onSetCreditAmount,
}: ManageUpgradeRequestModalProps) {
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>
            Manage request from {request?.requester.name}
          </DialogTitle>
        </DialogHeader>
        <DialogContainer>
          <div className="flex flex-col gap-2">
            {canUpgradePlan && (
              <Button
                size="sm"
                variant="highlight-secondary"
                icon={Check}
                label="Upgrade to max plan"
                className="w-full justify-start"
                onClick={() => {
                  if (request) {
                    onUpgradePlan(request);
                  }
                  onClose();
                }}
              />
            )}
            <Button
              size="sm"
              variant="outline"
              label="Allow unlimited spend"
              className="w-full justify-start"
              onClick={() => {
                if (request) {
                  onAllowUnlimitedSpend(request);
                }
                onClose();
              }}
            />
            <Button
              size="sm"
              variant="outline"
              label="Set credit amount"
              className="w-full justify-start"
              onClick={() => {
                if (request) {
                  onSetCreditAmount(request);
                }
                onClose();
              }}
            />
          </div>
        </DialogContainer>
      </DialogContent>
    </Dialog>
  );
}
