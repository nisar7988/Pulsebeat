const mockStorage = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => mockStorage.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => {
      mockStorage.set(k, v);
    }),
    removeItem: jest.fn(async (k: string) => {
      mockStorage.delete(k);
    }),
  },
}));

const mockListeners = new Map<string, (event?: any) => void>();
const mockQueueState = { queue: [] as any[], activeIndex: 0 };

jest.mock('react-native-track-player', () => ({
  __esModule: true,
  default: {
    setupPlayer: jest.fn(async () => {}),
    updateOptions: jest.fn(async () => {}),
    addEventListener: jest.fn((event: string, cb: (payload: any) => void) => {
      mockListeners.set(event, cb);
      return { remove: jest.fn() };
    }),
    setRepeatMode: jest.fn(async () => {}),
    getRepeatMode: jest.fn(async () => 0),
    getPlaybackState: jest.fn(async () => ({ state: 'playing' })),
    getProgress: jest.fn(async () => ({ position: 0, duration: 180 })),
    pause: jest.fn(async () => {}),
    play: jest.fn(async () => {}),
    stop: jest.fn(async () => {}),
    seekTo: jest.fn(async () => {}),
    skip: jest.fn(async (idx: number) => {
      mockQueueState.activeIndex = idx;
      mockListeners.get('playback-active-track-changed')?.({
        track: mockQueueState.queue[idx],
      });
    }),
    skipToNext: jest.fn(async () => {
      if (mockQueueState.activeIndex < mockQueueState.queue.length - 1) {
        mockQueueState.activeIndex += 1;
        mockListeners.get('playback-active-track-changed')?.({
          track: mockQueueState.queue[mockQueueState.activeIndex],
        });
      }
    }),
    skipToPrevious: jest.fn(async () => {}),
    reset: jest.fn(async () => {
      mockQueueState.queue = [];
      mockQueueState.activeIndex = 0;
    }),
    add: jest.fn(async (tracks: any | any[]) => {
      const list = Array.isArray(tracks) ? tracks : [tracks];
      const wasEmpty = mockQueueState.queue.length === 0;
      mockQueueState.queue.push(...list);
      if (wasEmpty && mockQueueState.queue.length > 0) {
        mockQueueState.activeIndex = 0;
        mockListeners.get('playback-active-track-changed')?.({
          track: mockQueueState.queue[0],
        });
      }
    }),
    getActiveTrack: jest.fn(
      async () => mockQueueState.queue[mockQueueState.activeIndex] ?? null,
    ),
    getQueue: jest.fn(async () => mockQueueState.queue),
    getActiveTrackIndex: jest.fn(async () => mockQueueState.activeIndex),
  },
  AppKilledPlaybackBehavior: { PausePlayback: 'pause' },
  Capability: {
    Play: 'play',
    Pause: 'pause',
    SkipToNext: 'next',
    SkipToPrevious: 'prev',
    SeekTo: 'seek',
  },
  Event: {
    PlaybackState: 'playback-state',
    PlaybackActiveTrackChanged: 'playback-active-track-changed',
  },
  RepeatMode: { Off: 0, Track: 1 },
  State: {
    Playing: 'playing',
    Buffering: 'buffering',
    Paused: 'paused',
    Stopped: 'stopped',
    None: 'none',
  },
}));

jest.mock('expo-file-system', () => ({
  Directory: class {},
  File: class {},
  Paths: { document: 'file:///mock-docs' },
}));

jest.mock('../src/service/widgetSync', () => ({
  syncPlaybackWidget: jest.fn(),
  syncWidgetProgress: jest.fn(),
}));

const mockGetSongDetails = jest.fn(async (_id: string) => ({ data: [] as any[] }));
const mockGetSongSuggestions = jest.fn(async (_id: string) => ({ data: [] as any[] }));
const mockGetSongBySearch = jest.fn(async (_q: string) => ({ data: { results: [] as any[] } }));

jest.mock('../src/service/music', () => ({
  getSongDetails: (id: string) => mockGetSongDetails(id),
  getSongSuggestions: (id: string) => mockGetSongSuggestions(id),
  getSongBySearch: (q: string) => mockGetSongBySearch(q),
}));

import TrackPlayer from 'react-native-track-player';
import {
  initializePlayer,
  isPlaybackPendingForSong,
  playQueueAndNavigate,
  skipToNextSong,
} from '../src/service/player';
import { useCurrentSongStore } from '../src/store/useCurrentSongStore';
import { useListeningStore } from '../src/store/useListeningStore';
import type { Song } from '../src/types/song';

const makeSong = (id: string, name: string, withUrl = true): Song => ({
  id,
  name,
  type: 'song',
  year: '2025',
  releaseDate: null,
  duration: 200,
  label: '',
  explicitContent: false,
  playCount: 0,
  language: 'hindi',
  hasLyrics: false,
  lyricsId: null,
  url: '',
  copyright: '',
  album: { id: 'alb-1', name: 'Album', url: '' },
  artists: {
    primary: [{ id: 'art-1', name: 'Shreya Ghoshal', url: '' }],
    featured: [],
    all: [{ id: 'art-1', name: 'Shreya Ghoshal', url: '' }],
  },
  image: [{ quality: '500x500', url: 'https://example.com/art.jpg' }],
  downloadUrl: withUrl
    ? [{ quality: '320kbps', url: `https://example.com/${id}.mp3` }]
    : [],
});

async function flushQueueSetup() {
  // Wait for requestAnimationFrame + setTimeout(..., 50) + async microtasks
  await new Promise<void>((resolve) => setTimeout(() => resolve(), 100));
}

describe('queue playback from search and artist lists', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockQueueState.queue = [];
    mockQueueState.activeIndex = 0;
    useCurrentSongStore.getState().setCurrentSong(null);
    useCurrentSongStore.getState().setIsPlaying(false);
    useCurrentSongStore.getState().setIsShuffle(false);
    useListeningStore.getState().clearHistory();
    await initializePlayer();
  });

  test('playing 5th song from a 10-song list queues all songs and skips sequentially to 6th on next', async () => {
    const pastSong = makeSong('past-1', 'Old Listened Song');
    useListeningStore.getState().recordPlay(pastSong);

    const songs = Array.from({ length: 10 }, (_, i) =>
      makeSong(`s-${i + 1}`, `Shreya Song ${i + 1}`),
    );
    const navigation = { navigate: jest.fn() };

    playQueueAndNavigate(navigation, songs, 4);

    // Immediately marks target song as pending so PlayerScreen won't hijack with single-song playSong
    expect(isPlaybackPendingForSong('s-5')).toBe(true);
    expect(useCurrentSongStore.getState().currentSong?.id).toBe('s-5');
    expect(navigation.navigate).toHaveBeenCalledWith('Player', { song: songs[4] });

    await flushQueueSetup();

    expect(isPlaybackPendingForSong('s-5')).toBe(false);
    expect(mockQueueState.queue.map((t) => t.id)).toEqual(songs.map((s) => s.id));
    expect(mockQueueState.activeIndex).toBe(4);
    expect(useCurrentSongStore.getState().currentSong?.id).toBe('s-5');

    // Transient index-0 event during add() must not record a play for s-1
    const recentIds = useListeningStore
      .getState()
      .recentPlays.map((s) => s.id);
    expect(recentIds).not.toContain('s-1');

    // Clicking Next should play 6th song (s-6), NOT past-1 or suggestions
    await skipToNextSong();
    expect(mockQueueState.activeIndex).toBe(5);
    expect(useCurrentSongStore.getState().currentSong?.id).toBe('s-6');
    expect(mockGetSongSuggestions).not.toHaveBeenCalled();

    // Clicking Next again plays 7th song (s-7)
    await skipToNextSong();
    expect(mockQueueState.activeIndex).toBe(6);
    expect(useCurrentSongStore.getState().currentSong?.id).toBe('s-7');
  });

  test('playQueueAndNavigate resolves targetSong downloadUrl if missing while preserving queue', async () => {
    const songs = [
      makeSong('a-1', 'Artist Song 1'),
      makeSong('a-2', 'Artist Song 2', false),
      makeSong('a-3', 'Artist Song 3'),
    ];
    mockGetSongDetails.mockResolvedValueOnce({
      data: [
        {
          id: 'a-2',
          downloadUrl: [{ quality: '320kbps', url: 'https://example.com/a-2.mp3' }],
        },
      ],
    });

    const navigation = { navigate: jest.fn() };
    playQueueAndNavigate(navigation, songs, 1);
    await flushQueueSetup();

    expect(mockQueueState.queue.map((t) => t.id)).toEqual(['a-1', 'a-2', 'a-3']);
    expect(mockQueueState.activeIndex).toBe(1);
    expect(useCurrentSongStore.getState().currentSong?.id).toBe('a-2');

    await skipToNextSong();
    expect(mockQueueState.activeIndex).toBe(2);
    expect(useCurrentSongStore.getState().currentSong?.id).toBe('a-3');
  });

  test('skipToNextSong resolves active index from activeTrack id if native getActiveTrackIndex returns undefined', async () => {
    const songs = [
      makeSong('q-1', 'Queue 1'),
      makeSong('q-2', 'Queue 2'),
      makeSong('q-3', 'Queue 3'),
    ];
    const navigation = { navigate: jest.fn() };
    playQueueAndNavigate(navigation, songs, 0);
    await flushQueueSetup();

    (TrackPlayer.getActiveTrackIndex as jest.Mock).mockResolvedValueOnce(undefined);
    await skipToNextSong();

    expect(mockGetSongSuggestions).not.toHaveBeenCalled();
    expect(mockQueueState.activeIndex).toBe(1);
    expect(useCurrentSongStore.getState().currentSong?.id).toBe('q-2');
  });
});
