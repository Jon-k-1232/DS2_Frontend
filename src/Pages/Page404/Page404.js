import { useContext } from 'react';
import { motion } from 'framer-motion';
import { Link as RouterLink } from 'react-router-dom';
import { styled } from '@mui/material/styles';
import { Box, Button, Typography, Container } from '@mui/material';
import { MotionContainer, varBounceIn } from '.';
import Page from '../../Components/Page';
import { context } from '../../App';
import { getDefaultLandingRoute } from '../../utils/navigation';

const RootStyle = styled(Page)({
	display: 'flex',
	minHeight: '100%',
	alignItems: 'center'
});

export default function Page404() {
	// Home is the signed-in user's own landing page; '/' only bounces to the login screen.
	const accessLevel = useContext(context)?.loggedInUser?.accessLevel;
	const home = accessLevel ? getDefaultLandingRoute(accessLevel) : '/';
	return (
		<RootStyle>
			<Container>
				<MotionContainer initial='initial' open>
					{/* The top space clears the layout's absolutely positioned logo header (24px inset on phones, 40px from sm). */}
					<Box sx={{ maxWidth: 480, margin: 'auto', textAlign: 'center', pt: { xs: 12, sm: 15 }, pb: { xs: 5, sm: 10 } }}>
						<motion.div variants={varBounceIn}>
							<Typography variant='h3' component='h1' paragraph sx={{ color: 'text.primary' }}>
								Sorry, page not found!
							</Typography>
						</motion.div>
						<Typography sx={{ color: 'text.secondary' }}>
							Sorry, we couldn’t find the page you’re looking for. Perhaps you’ve mistyped the URL? Be sure to check your spelling.
						</Typography>

						<motion.div variants={varBounceIn}>
							<Box component='img' alt='' src='/static/illustrations/illustration_404.svg' sx={{ height: 260, mx: 'auto', my: { xs: 5, sm: 10 } }} />
						</motion.div>

						<Button to={home} size='large' variant='contained' component={RouterLink}>
							Go to home page
						</Button>
					</Box>
				</MotionContainer>
			</Container>
		</RootStyle>
	);
}
