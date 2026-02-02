const webcamFeed = document.getElementById('webcamFeed');
const overlayCanvas = document.getElementById('overlayCanvas');
const overlayContext = overlayCanvas.getContext('2d');
const startButton = document.getElementById('startCapture'); // Corrected ID
const stopButton = document.getElementById('stopCapture');   // Corrected ID
const statusMessage = document.getElementById('statusMessage');
const autismStatusSpan = document.getElementById('autismStatus');
const emotionSequenceSpan = document.getElementById('emotionSequence');
const videoLink = document.getElementById('videoLink');

const imageUpload = document.getElementById('imageUpload');
const uploadImageButton = document.getElementById('uploadImageButton');
const imageStatus = document.getElementById('imageStatus');
// Removed imageResultsDiv, imageClassSpan, imageConfidenceSpan

const videoUpload = document.getElementById('videoUpload');
const uploadVideoButton = document.getElementById('uploadVideoButton');
const videoStatus = document.getElementById('videoStatus');
const resultsSection = document.getElementById('results'); // New: Reference to the main results div

let stream;
let recordingInterval;
let framesToSend = [];
const captureDuration = 15000; // 15 seconds in milliseconds
const frameCaptureInterval = 200; // Capture 5 frames per second for smoother real-time (200ms)
const countdownDisplay = document.getElementById('countdownDisplay'); // Added countdown display reference

const backendUrl = ''; // Use relative path since Flask serves both frontend and backend
const loggedInUsername = document.body.dataset.username; // Get username from body data attribute

// --- Webcam Real-time Analysis Logic ---

startButton.addEventListener('click', async () => {
    const patientName = loggedInUsername; // Use the username from the session
    if (!patientName) {
        alert('User not logged in or patient name not available.');
        return;
    }
    startButton.disabled = true;
    stopButton.disabled = false;
    resetResults(); // This will also hide the results section
    statusMessage.textContent = 'Starting webcam...';

    try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
        webcamFeed.srcObject = stream;

        webcamFeed.onloadedmetadata = () => {
            overlayCanvas.width = webcamFeed.videoWidth;
            overlayCanvas.height = webcamFeed.videoHeight;
            // Position canvas over video
            overlayCanvas.style.top = webcamFeed.offsetTop + 'px';
            overlayCanvas.style.left = webcamFeed.offsetLeft + 'px';
            overlayCanvas.style.position = 'absolute';

            statusMessage.textContent = 'Webcam started. Capturing frames for 15 seconds...';
            startFrameCapture(patientName);
        };
        
    } catch (error) {
        console.error('Error accessing webcam:', error);
        statusMessage.textContent = 'Error: Could not access webcam.';
        startButton.disabled = false;
    }
});

stopButton.addEventListener('click', () => {
    stopCapture();
    statusMessage.textContent = 'Webcam stopped.';
    countdownDisplay.textContent = ''; // Clear countdown on stop
});

function startFrameCapture(patientName) {
    framesToSend = [];
    let startTime = Date.now();
    let countdownSeconds = captureDuration / 1000;
    countdownDisplay.textContent = `Time remaining: ${countdownSeconds}s`;

    recordingInterval = setInterval(async () => {
        const currentTime = Date.now();
        const elapsedSeconds = Math.floor((currentTime - startTime) / 1000);
        const remainingSeconds = countdownSeconds - elapsedSeconds;
        countdownDisplay.textContent = `Time remaining: ${remainingSeconds}s`;

        if (currentTime - startTime >= captureDuration) {
            clearInterval(recordingInterval);
            stopCapture();
            statusMessage.textContent = 'Sending frames to backend for analysis...';
            countdownDisplay.textContent = ''; // Clear countdown after analysis
            sendFramesToBackend(patientName, framesToSend);
        return;
    }

        // Capture frame from video
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = webcamFeed.videoWidth;
        tempCanvas.height = webcamFeed.videoHeight;
        const tempContext = tempCanvas.getContext('2d');
        tempContext.drawImage(webcamFeed, 0, 0, tempCanvas.width, tempCanvas.height);

        const imageDataUrl = tempCanvas.toDataURL('image/jpeg', 0.8);
        const base64Frame = imageDataUrl.split(',')[1]; // Get base64 part

        // Store frame for batch analysis later
        framesToSend.push(base64Frame);

        // Send single frame for real-time prediction
        try {
            const response = await fetch(`${backendUrl}/predict_emotion_frame`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ frame: base64Frame }),
            });
            const result = await response.json();

            // Clear previous drawings and redraw current frame on overlay canvas
            overlayContext.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
            // Ensure webcamFeed is visible before drawing on canvas if it's paused or stopped
            if (webcamFeed.readyState === 4) { // Check if video is ready to play
                overlayContext.drawImage(webcamFeed, 0, 0, overlayCanvas.width, overlayCanvas.height); // Draw current video frame
            }

            if (response.ok && result.bounding_box) {
                const [x, y, w, h] = result.bounding_box;
                // Draw bounding box
                overlayContext.strokeStyle = 'red';
                overlayContext.lineWidth = 2;
                overlayContext.strokeRect(x, y, w, h);

                // Draw emotion text
                overlayContext.fillStyle = 'white';
                overlayContext.font = '20px Arial';
                overlayContext.fillText(result.emotion, x + 5, y - 10);
            }
        } catch (error) {
            console.error('Error sending frame for real-time prediction:', error);
            // Continue, don't block the main capture
        }
    }, frameCaptureInterval);
}

function stopCapture() {
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        webcamFeed.srcObject = null;
    }
    if (recordingInterval) {
        clearInterval(recordingInterval);
    }
    // Clear canvas when stopped
    overlayContext.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

            startButton.disabled = false;
    stopButton.disabled = true;
}

async function sendFramesToBackend(patientName, frames) {
    try {
        const response = await fetch(`${backendUrl}/predict_emotion`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                patientName: patientName,
                frames: frames
            }),
        });

        const result = await response.json();

        if (response.ok) {
            autismStatusSpan.textContent = result.status;
            emotionSequenceSpan.textContent = result.emotion_sequence.join(', ');
            if (result.video_link && result.video_link !== 'N/A') {
                videoLink.textContent = 'Download Video';
                const videoFileName = result.video_link.split(/[\\/]/).pop();
                videoLink.href = `/videos/${videoFileName}`;
                resultsSection.style.display = 'block'; // Show results after webcam analysis
            } else {
                videoLink.textContent = 'No video generated';
                resultsSection.style.display = 'block'; // Show results even if no video
            }
            statusMessage.textContent = 'Analysis complete.';
        } else {
            statusMessage.textContent = `Error: ${result.error || 'Unknown error'}`;
        }
    } catch (error) {
        console.error('Error sending frames to backend:', error);
        statusMessage.textContent = 'Error: Could not connect to backend or process data.';
    }
}

// --- Image Upload Logic ---

uploadImageButton.addEventListener('click', async () => {
    const patientName = loggedInUsername; // Use the username from the session
    if (!patientName) {
        alert('User not logged in or patient name not available.');
        return;
    }

    const file = imageUpload.files[0];
    if (!file) {
        imageStatus.textContent = 'Please select an image file.';
        return;
    }

    imageStatus.textContent = 'Uploading image...';
    resultsSection.style.display = 'none'; // Hide previous results, if any

    const formData = new FormData();
    formData.append('image', file);
    formData.append('patientName', patientName); // Pass patient name for image analysis too

    try {
        const response = await fetch(`${backendUrl}/predict_autism_image`, {
                method: 'POST',
            body: formData,
            });

            const result = await response.json();

        if (response.ok) {
            autismStatusSpan.textContent = result.class_name;
            emotionSequenceSpan.textContent = `Confidence: ${(result.confidence_score * 100).toFixed(2)}%`; // Display confidence here
            videoLink.textContent = 'N/A'; // No video for image analysis
            videoLink.href = '#';
            resultsSection.style.display = 'block'; // Show the unified results section
            imageStatus.textContent = 'Image analysis complete.';
    } else {
            imageStatus.textContent = `Error: ${result.error || 'Unknown error'}`;
            resultsSection.style.display = 'none';
            }
        } catch (error) {
        console.error('Error uploading image:', error);
        imageStatus.textContent = 'Error: Could not connect to backend or process image.';
        resultsSection.style.display = 'none';
    }
});

// --- Video Upload Logic ---

uploadVideoButton.addEventListener('click', async () => {
    const patientName = loggedInUsername; // Use the username from the session
    if (!patientName) {
        alert('User not logged in or patient name not available.');
            return;
        }

    const file = videoUpload.files[0];
    if (!file) {
        videoStatus.textContent = 'Please select a video file.';
        return;
    }

    videoStatus.textContent = 'Uploading video...';
    resultsSection.style.display = 'none'; // Hide previous results

    const formData = new FormData();
    formData.append('video', file);
    formData.append('patientName', patientName);

    try {
        const response = await fetch(`${backendUrl}/predict_autism_video`, {
            method: 'POST',
            body: formData,
        });

        const result = await response.json();

        if (response.ok) {
            autismStatusSpan.textContent = result.status;
            emotionSequenceSpan.textContent = result.emotion_sequence.join(', ');
            if (result.video_link && result.video_link !== 'N/A') {
                videoLink.textContent = 'Download Video';
                const videoFileName = result.video_link.split(/[\\/]/).pop();
                videoLink.href = `/videos/${videoFileName}`;
            } else {
                videoLink.textContent = 'No video generated';
            }
            videoStatus.textContent = 'Video analysis complete.';
            resultsSection.style.display = 'block'; // Show results after video analysis
        } else {
            videoStatus.textContent = `Error: ${result.error || 'Unknown error'}`;
            resultsSection.style.display = 'none';
        }
    } catch (error) {
        console.error('Error uploading video:', error);
        videoStatus.textContent = 'Error: Could not connect to backend or process video.';
        resultsSection.style.display = 'none';
    }
});

// --- Helper Functions ---
function resetResults() {
    autismStatusSpan.textContent = 'N/A';
    emotionSequenceSpan.textContent = 'N/A';
    videoLink.textContent = 'N/A';
    videoLink.href = '#';
    // Removed direct references to imageClassSpan, imageConfidenceSpan
    // imageResultsDiv is replaced by resultsSection
    resultsSection.style.display = 'none'; // Hide the unified results section
}

// Initial setup
window.onload = () => {
    // You might want to automatically start webcam or keep it off by default
    // startWebcam(); 
};
