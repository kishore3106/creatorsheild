import { jsPDF } from 'jspdf';
import type { EvidenceReport, ProtectedVideo } from '../types/creatorshield';

export function downloadRegistrationCertificatePdf(video: ProtectedVideo): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const margin = 48;
  let y = 56;

  doc.setFillColor(16, 16, 16);
  doc.rect(0, 0, 595, 842, 'F');

  doc.setDrawColor(245, 213, 71);
  doc.setLineWidth(2);
  doc.rect(28, 28, 539, 786);

  doc.setTextColor(245, 213, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('CREATORSHIELD CRYPTOGRAPHIC OWNERSHIP CERTIFICATE', margin, y);
  y += 28;

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.text(video.title, margin, y, { maxWidth: 499 });
  y += 38;

  doc.setDrawColor(50, 50, 50);
  doc.setLineWidth(1);
  doc.line(margin, y, 595 - margin, y);
  y += 28;

  const rows: Array<[string, string]> = [
    ['Registration ID', video.registrationId],
    ['Creator / Owner', video.creatorName],
    ['Content SHA-256 Hash (bytes32)', video.blockchainRecord?.contentHash ?? `0x${video.sha256Hash}`],
    ['Video Duration & Resolution', `${video.durationSec}s / ${video.resolution}`],
    ['Blockchain Network', video.blockchainRecord?.network ?? 'Polygon Amoy Testnet (80002)'],
    ['Smart Contract Address', video.blockchainRecord?.contractAddress || '0x39ED559626BD40746F85097cc842Ef36CC53f2fe'],
    ['Creator Wallet Address', video.blockchainRecord?.walletAddress ?? 'Not anchored on-chain'],
    ['Transaction Hash', video.blockchainRecord?.transactionHash ?? 'Pending'],
    ['Block Number', video.blockchainRecord ? String(video.blockchainRecord.blockNumber) : '—'],
    ['Registration Timestamp', new Date(video.blockchainRecord?.registeredAt ?? video.createdAt).toUTCString()],
    ['Record Mode', video.isDemo ? 'DEMO DATA (Simulated Sample)' : 'Polygon Amoy Confirmed Record'],
  ];

  for (const [label, value] of rows) {
    doc.setTextColor(163, 163, 163);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(label.toUpperCase(), margin, y);
    y += 15;

    doc.setTextColor(255, 255, 255);
    doc.setFont('courier', 'normal');
    doc.setFontSize(10);
    const wrapped = doc.splitTextToSize(value, 499);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 14 + 12;
  }

  y += 14;
  doc.setDrawColor(60, 60, 60);
  doc.line(margin, y, 595 - margin, y);
  y += 22;

  doc.setTextColor(163, 163, 163);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const disclaimer =
    'Notice: This certificate records cryptographic SHA-256 digest evidence and perceptual fingerprint metadata anchored at the specified timestamp. Blockchain anchoring provides tamper-evident proof of existence and does not by itself constitute formal legal copyright adjudication.';
  doc.text(doc.splitTextToSize(disclaimer, 499), margin, y);

  doc.save(`CreatorShield_Certificate_${video.registrationId}.pdf`);
}

export function downloadEvidenceReportPdf(report: EvidenceReport): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const margin = 48;
  let y = 56;

  doc.setFillColor(16, 16, 16);
  doc.rect(0, 0, 595, 842, 'F');

  doc.setDrawColor(245, 213, 71);
  doc.setLineWidth(1.5);
  doc.rect(28, 28, 539, 786);

  doc.setTextColor(245, 213, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('CREATORSHIELD COPYRIGHT INFRINGEMENT EVIDENCE REPORT', margin, y);
  y += 24;

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(report.videoTitle, margin, y, { maxWidth: 499 });
  y += 28;

  doc.setTextColor(163, 163, 163);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Report ID: ${report.id}   |   Generated: ${new Date(report.createdAt).toUTCString()}`,
    margin,
    y
  );
  y += 22;

  doc.setDrawColor(50, 50, 50);
  doc.line(margin, y, 595 - margin, y);
  y += 22;

  const sections: Array<[string, string]> = [
    ['Creator / Rights Claimant', report.creatorName],
    ['Original Registration ID', report.registrationId],
    ['Original SHA-256 Digest', report.originalSha256],
    ['Blockchain Transaction Proof', report.transactionHash],
    ['Suspected Platform & Uploader', `${report.platform} — ${report.suspectedUploader}`],
    ['Suspected Content URL', report.suspectedUrl],
    [
      'Machine Similarity Scores',
      `Visual Perceptual Similarity: ${report.visualSimilarity}%   |   Audio Spectral Similarity: ${report.audioSimilarity}%`,
    ],
    [
      'Detected Visual/Audio Alterations',
      report.detectedModifications.length > 0
        ? report.detectedModifications.join(', ')
        : 'None flagged',
    ],
    [
      'Matched Video Segments',
      report.matchedSegments.length > 0
        ? report.matchedSegments
            .map(
              (s) =>
                `Orig ${s.originalStartSec}s-${s.originalEndSec}s <-> Suspected ${s.suspectedStartSec}s-${s.suspectedEndSec}s (${s.frameSimilarity}%)`
            )
            .join('\n')
        : 'Segment timestamps unavailable',
    ],
  ];

  for (const [label, value] of sections) {
    doc.setTextColor(245, 213, 71);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(label.toUpperCase(), margin, y);
    y += 14;

    doc.setTextColor(245, 245, 245);
    doc.setFont('courier', 'normal');
    doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(value, 499);
    doc.text(lines, margin, y);
    y += lines.length * 13 + 12;
  }

  y += 8;
  doc.setDrawColor(245, 166, 35);
  doc.rect(margin, y, 499, 64);
  doc.setTextColor(245, 166, 35);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('EVIDENTIARY DISTINCTION NOTICE', margin + 12, y + 18);
  doc.setTextColor(210, 210, 210);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    doc.splitTextToSize(
      'Automated perceptual similarity percentages and audio correlation metrics represent machine-generated technical indicators and do not constitute formal legal determination of copyright infringement.',
      475
    ),
    margin + 12,
    y + 34
  );

  doc.save(`CreatorShield_Evidence_${report.id}.pdf`);
}
