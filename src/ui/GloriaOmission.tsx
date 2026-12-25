import type { GloriaOmissionReason } from '../core/liturgy/massSpecials.ts';
import { gloriaExplanation } from '../core/liturgy/reEdification.ts';
import LiturgicalExplanationControl, { type LiturgicalExplanationProps } from './LiturgicalExplanation.tsx';

type Props = Omit<LiturgicalExplanationProps, 'explanation'> & { reason: GloriaOmissionReason };

/** Preserve the original exact Gloria marker and its public control contract. */
export default function GloriaOmissionControl({ reason, ...props }: Props) {
  return <LiturgicalExplanationControl explanation={gloriaExplanation(reason)} {...props} />;
}
