import { ToastHost } from './components/common';
import { useRoute } from './hooks';
import { CourseDetail, NewCourse } from './screens/CourseDetail';
import { Courses } from './screens/Courses';
import { Home } from './screens/Home';
import { MapCourse } from './screens/MapCourse';
import { Play } from './screens/Play';
import { Scorecard } from './screens/Scorecard';
import { SettingsScreen } from './screens/Settings';

function Screen() {
  const [a, b, c, d] = useRoute();
  switch (a) {
    case 'courses':
      return <Courses />;
    case 'new-course':
      return <NewCourse />;
    case 'course':
      if (c === 'map') return <MapCourse id={b} hole={Number(d) || 1} />;
      if (c === 'card') return <Scorecard id={b} />;
      return <CourseDetail id={b} />;
    case 'play':
      return <Play key={`${b}/${c}/${d}`} courseId={b} startHole={Number(c) || 1} holesToPlay={Number(d) || 18} />;
    case 'settings':
      return <SettingsScreen />;
    default:
      return <Home />;
  }
}

export function App() {
  return (
    <>
      <Screen />
      <ToastHost />
    </>
  );
}
