// What an InspectionPane hands its detail: the close control and how the pane is laid out.
export interface DetailControls {
  close: () => void;
  // False in a narrow pane that replaces the list; the close control then reads Back to `label`.
  wide: boolean;
  label: string;
}
