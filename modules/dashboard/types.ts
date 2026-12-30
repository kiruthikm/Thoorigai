export type DashboardSummary = {
  studentCount: number
  revenuePaise: number
  /** CGST + SGST recorded on payments (F-18: reported separately from fee revenue). */
  gstCollectedPaise?: number
  /** Still to collect from students who are attending. */
  outstandingPaise: number
  /** Owed by students on hold: kept out of outstandingPaise until they resume. */
  onHoldPaise: number
  eligibleCount: number
  monthlyRevenuePaise: number
  courseMix: { course: string; studentCount: number }[]
}
