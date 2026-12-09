import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  ArcElement,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from "chart.js";

ChartJS.register(
  CategoryScale,
  LinearScale,
  ArcElement,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
);

// Charts are UI text too: labels, legends and tooltips use the same Arial
// stack as the rest of the system (Chart.js defaults to a system font list).
ChartJS.defaults.font.family = "Arial, Helvetica, sans-serif";
ChartJS.defaults.font.size = 12;
