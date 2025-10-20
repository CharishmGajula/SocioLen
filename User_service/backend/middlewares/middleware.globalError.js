function globalError(err,req,res,next)
{
    console.log(`Sorry Unexpected error Details:${err.stack}`);
    const statusCode=err.status || 500;

    res.status(statusCode).json({
        status:"error",
        message:err.message || "Sorry something went wrong!"
    });
}

export default globalError;